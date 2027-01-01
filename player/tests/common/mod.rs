#![allow(dead_code)] // no test uses all of it

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::future::Future;
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

use jsmusicdb_player::collection::Track;
use jsmusicdb_player::error::{Error, Result};
use jsmusicdb_player::mpv::{Listener, Mpv, MpvEvent, Reply, Signal, Target};
use jsmusicdb_player::player::Library;

/// Runs a test as the player runs: on one thread.
pub fn run<T>(test: impl Future<Output = T>) -> T {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    tokio::task::LocalSet::new().block_on(&runtime, test)
}

pub async fn pause(ms: u64) {
    tokio::time::sleep(Duration::from_millis(ms)).await;
}

pub async fn settle() {
    pause(5).await;
}

/// An entry in mpv's list.
#[derive(Clone, Debug)]
pub struct Listed {
    pub id: i64,
    pub url: String,
    pub options: String,
}

type BusyWith = fn(&Target) -> u32;

/// mpv as far as the player knows it: a list, and events when told to.
pub struct FakeMpv {
    listener: RefCell<Option<Listener>>,
    pub commands: RefCell<Vec<Vec<Value>>>,
    /// The entries in its list, the one it plays first.
    pub list: RefCell<Vec<Listed>>,
    /// Whether a file plays once it is loaded.
    pub plays: Cell<bool>,
    /// The audio output it has, if it has one.
    pub output: Cell<Option<&'static str>>,
    pub version: Cell<&'static str>,
    /// The devices it was started again with.
    pub targets: RefCell<Vec<Target>>,
    /// For how many files the device is still in use.
    pub busy: Cell<u32>,
    /// The same, from the moment it has a device to itself or not.
    pub busy_with: Cell<Option<BusyWith>>,
    ids: Cell<i64>,
}

impl FakeMpv {
    pub fn new() -> Rc<Self> {
        Rc::new(Self {
            listener: RefCell::default(),
            commands: RefCell::default(),
            list: RefCell::default(),
            plays: Cell::new(true),
            output: Cell::new(Some("alsa")),
            version: Cell::new("mpv v0.41.0"),
            targets: RefCell::default(),
            busy: Cell::new(0),
            busy_with: Cell::new(None),
            ids: Cell::new(0),
        })
    }

    pub fn emit(&self, event: Value) {
        let event: MpvEvent = serde_json::from_value(event).unwrap();
        let listener = self.listener.borrow().clone();
        if let Some(listener) = listener {
            listener(Signal::Event(event));
        }
    }

    pub fn says(&self, prefix: &str, text: &str) {
        self.emit(json!({ "event": "log-message", "prefix": prefix, "text": text }));
    }

    pub fn at(&self, seconds: f64) {
        self.emit(json!({ "event": "property-change", "name": "time-pos", "data": seconds }));
    }

    pub fn cached_to(&self, seconds: Option<f64>) {
        self.emit(json!({
            "event": "property-change",
            "name": "demuxer-cache-time",
            "data": seconds,
        }));
    }

    /// The file ends, and the next in the list starts.
    pub fn end(&self) {
        self.end_with("eof", None);
    }

    pub fn end_with(&self, reason: &str, file_error: Option<&str>) {
        let ended = self.list.borrow_mut().remove(0);
        self.emit(json!({
            "event": "end-file",
            "reason": reason,
            "playlist_entry_id": ended.id,
            "file_error": file_error,
        }));
        let next = self.list.borrow().first().map(|entry| entry.id);
        if let Some(id) = next {
            self.emit(json!({ "event": "start-file", "playlist_entry_id": id }));
        }
    }

    pub fn exit(&self) {
        let listener = self.listener.borrow().clone();
        listener.unwrap()(Signal::Exit);
    }

    pub fn count(&self) -> usize {
        self.commands.borrow().len()
    }

    /// What it was told since the last time, each on a line.
    pub fn told(&self) -> Vec<String> {
        let text = |value: &Value| value.as_str().map_or(value.to_string(), str::to_owned);
        self.commands
            .take()
            .iter()
            .map(|args| args.iter().map(text).collect::<Vec<_>>().join(" "))
            .collect()
    }

    /// The names of the files in its list.
    pub fn files(&self) -> Vec<String> {
        let name = |entry: &Listed| {
            let file = entry.url.rsplit('/').next().unwrap();
            file.split('.').next().unwrap().to_owned()
        };
        self.list.borrow().iter().map(name).collect()
    }

    pub fn options(&self) -> Vec<String> {
        let list = self.list.borrow();
        list.iter().map(|entry| entry.options.clone()).collect()
    }

    /// The filters it got while it played.
    pub fn filters(&self) -> Vec<String> {
        let commands = self.commands.borrow();
        commands
            .iter()
            .filter(|args| args.get(1) == Some(&json!("file-local-options/af")))
            .map(|args| args[2].as_str().unwrap().to_owned())
            .collect()
    }

    fn load(&self, args: &[Value], reply: Option<Reply>) {
        let text = |value: &Value| value.as_str().unwrap().to_owned();
        self.ids.set(self.ids.get() + 1);
        let id = self.ids.get();
        let entry = Listed {
            id,
            url: text(&args[1]),
            options: text(args.last().unwrap()),
        };
        if let Some(reply) = reply {
            reply(&json!({ "playlist_entry_id": id }));
        }
        if args[2] == "append-play" && !self.list.borrow().is_empty() {
            self.list.borrow_mut().push(entry);
            return;
        }
        *self.list.borrow_mut() = vec![entry];
        self.emit(json!({ "event": "start-file", "playlist_entry_id": id }));
        if self.busy.get() > 0 {
            self.busy.set(self.busy.get() - 1);
            self.says("ao/alsa", "Device or resource busy");
            self.emit(json!({
                "event": "end-file",
                "reason": "error",
                "file_error": "audio output initialization failed",
                "playlist_entry_id": id,
            }));
        } else if self.plays.get() {
            self.emit(json!({ "event": "playback-restart" }));
        }
    }
}

impl Mpv for FakeMpv {
    fn listen(&self, listener: Listener) {
        *self.listener.borrow_mut() = Some(listener);
    }

    fn start(&self) -> LocalBoxFuture<'static, Result<()>> {
        async { Ok(()) }.boxed_local()
    }

    fn command(
        &self,
        args: Vec<Value>,
        reply: Option<Reply>,
    ) -> LocalBoxFuture<'static, Result<Value>> {
        self.commands.borrow_mut().push(args.clone());
        let mut answer = Ok(Value::Null);
        if args[0] == "playlist-clear" {
            self.list.borrow_mut().truncate(1);
            if let Some(reply) = reply {
                reply(&Value::Null);
            }
        } else if args[0] == "loadfile" {
            self.load(&args, reply);
        } else if args.get(1) == Some(&json!("mpv-version")) {
            answer = Ok(json!(self.version.get()));
        } else if args.get(1) == Some(&json!("current-ao")) {
            answer = match self.output.get() {
                Some(output) => Ok(json!(output)),
                None => Err(Error::new("mpv: property unavailable")),
            };
        }
        // like mpv's own, never there at once
        async {
            tokio::task::yield_now().await;
            answer
        }
        .boxed_local()
    }

    fn retarget(&self, target: Target) -> LocalBoxFuture<'static, ()> {
        if let Some(busy) = self.busy_with.get() {
            self.busy.set(busy(&target));
        }
        self.targets.borrow_mut().push(target);
        self.list.borrow_mut().clear();
        tokio::task::yield_now().boxed_local()
    }
}

pub fn track(id: &str) -> Track {
    Track {
        id: id.into(),
        title: id.to_uppercase(),
        path: format!("/{id}.flac"),
        duration_ms: Some(200_000),
        ..Track::default()
    }
}

pub struct FakeLibrary {
    tracks: HashMap<String, Rc<Track>>,
    asked: Cell<u32>,
}

impl FakeLibrary {
    pub fn new(tracks: impl IntoIterator<Item = Track>) -> Rc<Self> {
        Rc::new(Self {
            tracks: tracks
                .into_iter()
                .map(|track| (track.id.clone(), Rc::new(track)))
                .collect(),
            asked: Cell::new(0),
        })
    }
}

impl Library for FakeLibrary {
    fn track(&self, id: &str) -> LocalBoxFuture<'static, Result<Option<Rc<Track>>>> {
        let track = self.tracks.get(id).cloned();
        async {
            tokio::task::yield_now().await;
            Ok(track)
        }
        .boxed_local()
    }

    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>> {
        self.asked.set(self.asked.get() + 1);
        let url = format!("http://music{path}?{}", self.asked.get());
        async {
            tokio::task::yield_now().await;
            Ok(url)
        }
        .boxed_local()
    }
}

/// What was asked of the server of a test.
pub struct Request {
    pub method: String,
    pub path: String,
    headers: HashMap<String, String>,
    pub body: Vec<u8>,
}

impl Request {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).map(String::as_str)
    }

    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap()
    }
}

pub async fn read_request(socket: &mut TcpStream) -> Option<Request> {
    let mut from = BufReader::new(socket);
    let mut line = String::new();
    from.read_line(&mut line).await.ok()?;
    let mut parts = line.split_whitespace();
    let (method, path) = (parts.next()?.to_owned(), parts.next()?.to_owned());
    let mut headers = HashMap::new();
    loop {
        let mut line = String::new();
        from.read_line(&mut line).await.ok()?;
        let Some((name, value)) = line.trim().split_once(':') else {
            break;
        };
        headers.insert(name.to_lowercase(), value.trim().to_owned());
    }
    let length = headers
        .get("content-length")
        .map_or(0, |length| length.parse().unwrap());
    let mut body = vec![0; length];
    from.read_exact(&mut body).await.ok()?;
    Some(Request {
        method,
        path,
        headers,
        body,
    })
}

/// A server that answers each request with a status and a body. Returns its
/// address; it goes with the test.
pub async fn serve(answer: impl Fn(Request) -> (u16, Vec<u8>) + 'static) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let answer = Rc::new(answer);
    tokio::task::spawn_local(async move {
        loop {
            let (mut socket, _) = listener.accept().await.unwrap();
            let answer = answer.clone();
            tokio::task::spawn_local(async move {
                let Some(request) = read_request(&mut socket).await else {
                    return;
                };
                let (status, body) = answer(request);
                let length = if status == 204 {
                    String::new()
                } else {
                    format!("Content-Length: {}\r\n", body.len())
                };
                let head = format!("HTTP/1.1 {status} X\r\n{length}Connection: close\r\n\r\n");
                let _ = socket.write_all(head.as_bytes()).await;
                let _ = socket.write_all(&body).await;
            });
        }
    });
    address
}
