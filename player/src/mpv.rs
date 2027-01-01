use std::cell::RefCell;
use std::collections::HashMap;
use std::io::ErrorKind;
use std::process::Stdio;
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use serde::Deserialize;
use serde_json::{Value, json};
use tempfile::TempDir;
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWriteExt, BufReader, split};
use tokio::process::Child;
use tokio::sync::{Notify, mpsc, oneshot, watch};
use tokio::task::AbortHandle;
use tokio::time::sleep;

use crate::devices::free_device;
use crate::error::{Error, Result};
use crate::system::{command, mpv_missing, mpv_path};
use crate::tasks::{Together, together};

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct MpvEvent {
    pub event: String,
    pub name: Option<String>,
    pub data: Value,
    pub reason: Option<String>,
    pub file_error: Option<String>,
    pub playlist_entry_id: Option<i64>,
    pub prefix: Option<String>,
    pub text: Option<String>,
}

pub enum Signal {
    Event(MpvEvent),
    /// mpv stopped by itself.
    Exit,
}

pub type Listener = Rc<dyn Fn(Signal)>;
pub type Reply = Box<dyn FnOnce(&Value)>;

/// The device, and whether other programs can use it too.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Target {
    pub device: String,
    pub shared: bool,
}

/// What the player asks of mpv; a test has one of its own. Each of these does
/// its work also when nobody waits for the answer, except `start`.
pub trait Mpv {
    fn listen(&self, listener: Listener);
    fn start(&self) -> LocalBoxFuture<'static, Result<()>>;
    /// `reply` gets the answer at once, before any event that follows it.
    fn command(
        &self,
        args: Vec<Value>,
        reply: Option<Reply>,
    ) -> LocalBoxFuture<'static, Result<Value>>;
    /// Stops it: it starts again with this device.
    fn retarget(&self, target: Target) -> LocalBoxFuture<'static, ()>;
}

const START: Duration = Duration::from_secs(5);
/// How long mpv may take to stop by itself.
const QUIT: Duration = Duration::from_secs(1);

/// Nothing that touches the sound: no volume, no ReplayGain, no filters, and
/// straight to the device. Shared, the player gives each track its ReplayGain.
/// `weak` keeps the device open from track to track, and opens it anew for
/// another sample rate. Shared, the system's mixer sets the rate anyway: `yes`
/// keeps it open then too, so there is never a gap. The first track must not
/// open it in mono then: what follows would be mono too.
pub fn mpv_arguments(target: &Target, socket: &str) -> Vec<String> {
    let shared = target.shared;
    let mut arguments = vec![
        "--no-config".into(),
        "--no-terminal".into(),
        "--idle=yes".into(),
        "--no-video".into(),
        "--ytdl=no".into(),
        "--load-scripts=no".into(),
        "--sub-auto=no".into(),
        "--audio-file-auto=no".into(),
        format!("--audio-device={}", target.device),
        format!("--audio-exclusive={}", if shared { "no" } else { "yes" }),
        "--audio-fallback-to-null=no".into(),
        format!("--gapless-audio={}", if shared { "yes" } else { "weak" }),
    ];
    if shared {
        arguments.push("--audio-channels=stereo,quad,5.1,7.1".into());
    }
    arguments.extend(
        [
            // what the mixer of the system shows; on Linux also the name of the
            // icon that autostart.rs puts there
            "--audio-client-name=JSMusicDB",
            "--title=${?media-title:${media-title}}${!media-title:JSMusicDB}",
            "--prefetch-playlist=yes",
            "--volume=100",
            "--volume-max=100",
            "--replaygain=no",
            "--audio-pitch-correction=no",
            "--hr-seek=yes",
            "--cache=yes",
            "--cache-secs=600",
            "--demuxer-max-bytes=256MiB",
            "--demuxer-max-back-bytes=64MiB",
            "--network-timeout=30",
            "--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_on_network_error=1,reconnect_delay_max=20",
        ]
        .map(String::from),
    );
    arguments.push(format!("--input-ipc-server={socket}"));
    arguments
}

/// From 0.38 on `loadfile` has an index before its options; a git build is new.
pub fn loadfile_has_index(version: &Value) -> bool {
    let number = |text: &str| -> Option<u32> {
        let end = text
            .find(|c: char| !c.is_ascii_digit())
            .unwrap_or(text.len());
        text[..end].parse().ok()
    };
    let parsed = version.as_str().and_then(|text| {
        let text = text.strip_prefix("mpv ")?;
        let (major, minor) = text.strip_prefix('v').unwrap_or(text).split_once('.')?;
        Some((major.parse::<u32>().ok()?, number(minor)?))
    });
    parsed.is_none_or(|version| version >= (0, 38))
}

struct Pending {
    answer: oneshot::Sender<Result<Value>>,
    reply: Option<Reply>,
}

/// One mpv that runs.
struct Running {
    id: u64,
    /// What it is told; there once its socket is open.
    lines: Option<mpsc::UnboundedSender<String>>,
    reading: Option<AbortHandle>,
    kill: Rc<Notify>,
    exited: watch::Receiver<bool>,
    /// Its socket is in there; gone when this is.
    _folder: Option<TempDir>,
}

#[derive(Default)]
struct State {
    target: Target,
    running: Option<Running>,
    runs: u64,
    pending: HashMap<u64, Pending>,
    requests: u64,
    starting: Option<Together<Result<()>>>,
    closing: Option<Together<()>>,
    /// How many changes of device are on their way.
    retargeting: u32,
    /// It stops because it was asked to: nobody has to know.
    silent: bool,
    listener: Option<Listener>,
}

/// mpv as a program of its own, told what to do over its JSON socket.
pub struct MpvProcess {
    me: Weak<Self>,
    extra: Vec<String>,
    state: RefCell<State>,
}

impl MpvProcess {
    pub fn new(target: Target, extra: &[&str]) -> Rc<Self> {
        Rc::new_cyclic(|me| Self {
            me: me.clone(),
            extra: extra.iter().map(|&each| each.to_owned()).collect(),
            state: RefCell::new(State {
                target,
                ..State::default()
            }),
        })
    }

    fn me(&self) -> Rc<Self> {
        self.me.upgrade().expect("it is only made as an Rc")
    }

    async fn start_now(self: Rc<Self>, closing: Option<Together<()>>) -> Result<()> {
        if let Some(closing) = closing {
            closing.await;
        }
        let (folder, address) = address()?;
        let target = self.state.borrow().target.clone();
        let child = command(mpv_path())
            .args(mpv_arguments(&target, &address))
            .args(&self.extra)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| match error.kind() {
                ErrorKind::NotFound => Error::new(mpv_missing(std::env::consts::OS)),
                _ => error.into(),
            })?;
        let (exit, mut exited) = watch::channel(false);
        let kill = Rc::new(Notify::new());
        let id = {
            let mut state = self.state.borrow_mut();
            state.runs += 1;
            state.running = Some(Running {
                id: state.runs,
                lines: None,
                reading: None,
                kill: kill.clone(),
                exited: exited.clone(),
                _folder: folder,
            });
            state.runs
        };
        let (code, failed) = oneshot::channel();
        tokio::task::spawn_local(self.clone().watch(id, child, kill.clone(), code, exit));
        let socket = tokio::select! {
            socket = connect(&address) => socket.inspect_err(|_| kill.notify_one())?,
            code = failed => return Err(Error::new(format!(
                "mpv stopped ({}).",
                code.ok().flatten().map_or("killed".into(), |code| code.to_string())
            ))),
        };
        let (read, mut write) = split(socket);
        let (lines, mut to_write) = mpsc::unbounded_channel::<String>();
        tokio::task::spawn_local(async move {
            loop {
                tokio::select! {
                    line = to_write.recv() => match line {
                        Some(line) if write.write_all(line.as_bytes()).await.is_ok() => {}
                        _ => return,
                    },
                    _ = exited.changed() => return,
                }
            }
        });
        let reading = tokio::task::spawn_local(self.clone().read(read)).abort_handle();
        match &mut self.state.borrow_mut().running {
            Some(running) if running.id == id => {
                running.lines = Some(lines);
                running.reading = Some(reading);
                Ok(())
            }
            _ => {
                reading.abort();
                Err(Error::new("mpv stopped."))
            }
        }
    }

    /// Waits for the end of mpv, or makes it.
    async fn watch(
        self: Rc<Self>,
        id: u64,
        mut child: Child,
        kill: Rc<Notify>,
        code: oneshot::Sender<Option<i32>>,
        exit: watch::Sender<bool>,
    ) {
        let status = tokio::select! {
            status = child.wait() => status,
            () = kill.notified() => {
                let _ = child.start_kill();
                child.wait().await
            }
        };
        let _ = code.send(status.ok().and_then(|status| status.code()));
        self.gone(id);
        let _ = exit.send(true);
    }

    async fn read(self: Rc<Self>, from: impl AsyncRead + Unpin) {
        let mut from = BufReader::new(from);
        let mut line = Vec::new();
        while matches!(from.read_until(b'\n', &mut line).await, Ok(1..)) {
            // a name in a message need not be UTF-8
            if let Ok(message) = serde_json::from_str(&String::from_utf8_lossy(&line)) {
                self.receive(message);
            }
            line.clear();
        }
    }

    fn receive(&self, message: Value) {
        if message.get("event").is_some() {
            if let Ok(event) = serde_json::from_value(message) {
                self.tell(Signal::Event(event));
            }
            return;
        }
        let id = message["request_id"].as_u64().unwrap_or(0);
        let Some(pending) = self.state.borrow_mut().pending.remove(&id) else {
            return;
        };
        let answer = match message["error"].as_str() {
            Some("success") => {
                let data = message.get("data").cloned().unwrap_or_default();
                if let Some(reply) = pending.reply {
                    reply(&data);
                }
                Ok(data)
            }
            error => Err(Error::new(format!("mpv: {}", error.unwrap_or("no answer")))),
        };
        let _ = pending.answer.send(answer);
    }

    fn tell(&self, signal: Signal) {
        let listener = self.state.borrow().listener.clone();
        if let Some(listener) = listener {
            listener(signal);
        }
    }

    fn gone(&self, id: u64) {
        let silent = {
            let mut state = self.state.borrow_mut();
            let Some(running) = state.running.take_if(|running| running.id == id) else {
                return;
            };
            if let Some(reading) = running.reading {
                reading.abort();
            }
            for (_, pending) in state.pending.drain() {
                let _ = pending.answer.send(Err(Error::new("mpv stopped.")));
            }
            state.silent
        };
        if !silent {
            self.tell(Signal::Exit);
        }
    }

    pub async fn close(&self) {
        let (kill, mut exited) = {
            let mut state = self.state.borrow_mut();
            let Some(running) = &state.running else {
                return;
            };
            let running = (running.kill.clone(), running.exited.clone());
            state.silent = true;
            running
        };
        // asked first: on Windows a kill ends it at once, with the device open
        drop(self.command(vec![json!("quit")], None));
        if tokio::time::timeout(QUIT, exited.wait_for(|exited| *exited))
            .await
            .is_err()
        {
            kill.notify_one();
            let _ = exited.wait_for(|exited| *exited).await;
        }
    }
}

impl Mpv for MpvProcess {
    fn listen(&self, listener: Listener) {
        self.state.borrow_mut().listener = Some(listener);
    }

    fn start(&self) -> LocalBoxFuture<'static, Result<()>> {
        let me = self.me();
        async move {
            let starting = {
                let mut state = me.state.borrow_mut();
                let runs = state
                    .running
                    .as_ref()
                    .is_some_and(|running| running.lines.is_some());
                if runs && state.retargeting == 0 {
                    return Ok(());
                }
                // as it is now: a change from here on waits for this start
                let closing = state.closing.clone();
                state
                    .starting
                    .get_or_insert_with(|| {
                        let me = me.clone();
                        together(async move {
                            let started = me.clone().start_now(closing).await;
                            me.state.borrow_mut().starting = None;
                            started
                        })
                    })
                    .clone()
            };
            starting.await
        }
        .boxed_local()
    }

    fn command(
        &self,
        args: Vec<Value>,
        reply: Option<Reply>,
    ) -> LocalBoxFuture<'static, Result<Value>> {
        let (answer, answered) = oneshot::channel();
        {
            let mut state = self.state.borrow_mut();
            state.requests += 1;
            let id = state.requests;
            let line = json!({ "command": args, "request_id": id });
            let lines = state
                .running
                .as_ref()
                .and_then(|running| running.lines.as_ref());
            if lines.is_some_and(|lines| lines.send(format!("{line}\n")).is_ok()) {
                state.pending.insert(id, Pending { answer, reply });
            } else {
                let _ = answer.send(Err(Error::new("mpv does not run.")));
            }
        }
        async move {
            answered
                .await
                .unwrap_or_else(|_| Err(Error::new("mpv stopped.")))
        }
        .boxed_local()
    }

    fn retarget(&self, target: Target) -> LocalBoxFuture<'static, ()> {
        let me = self.me();
        let mut state = self.state.borrow_mut();
        let starting = state.starting.clone();
        let earlier = state.closing.clone();
        let before = std::mem::replace(&mut state.target, target.clone());
        state.retargeting += 1;
        // at once: a start from here on waits for it
        let closing = together(async move {
            // the start before this one may itself wait for an earlier change
            if let Some(earlier) = earlier {
                earlier.await;
            }
            if let Some(starting) = starting {
                let _ = starting.await;
            }
            me.close().await;
            if before.shared && !target.shared {
                free_device(&before.device).await;
            }
            let mut state = me.state.borrow_mut();
            state.silent = false;
            state.retargeting -= 1;
        });
        state.closing = Some(closing.clone());
        closing.boxed_local()
    }
}

/// Where mpv listens: whoever can open that has mpv.
#[cfg(unix)]
fn address() -> Result<(Option<TempDir>, String)> {
    // a folder only this user can open
    let folder = tempfile::Builder::new()
        .prefix("jsmusicdb-player-")
        .tempdir()?;
    let address = folder.path().join("mpv.sock");
    let address = address.to_string_lossy().into_owned();
    Ok((Some(folder), address))
}

#[cfg(windows)]
fn address() -> Result<(Option<TempDir>, String)> {
    let mut bytes = [0; 8];
    getrandom::fill(&mut bytes).map_err(|error| Error::new(format!("{error}.")))?;
    let name = crate::update::hex(&bytes);
    Ok((None, format!(r"\\.\pipe\jsmusicdb-player-{name}")))
}

#[cfg(unix)]
async fn open(address: &str) -> std::io::Result<tokio::net::UnixStream> {
    tokio::net::UnixStream::connect(address).await
}

#[cfg(windows)]
async fn open(address: &str) -> std::io::Result<tokio::net::windows::named_pipe::NamedPipeClient> {
    tokio::net::windows::named_pipe::ClientOptions::new().open(address)
}

#[cfg(unix)]
type Socket = tokio::net::UnixStream;
#[cfg(windows)]
type Socket = tokio::net::windows::named_pipe::NamedPipeClient;

async fn connect(address: &str) -> Result<Socket> {
    let until = Instant::now() + START;
    loop {
        match open(address).await {
            Ok(socket) => return Ok(socket),
            Err(_) if Instant::now() > until => {
                return Err(Error::new("mpv did not start in time."));
            }
            Err(_) => sleep(Duration::from_millis(50)).await,
        }
    }
}
