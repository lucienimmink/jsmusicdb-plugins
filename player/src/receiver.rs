use std::cell::{Cell, OnceCell, RefCell};
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use futures_util::future::LocalBoxFuture;
use futures_util::stream::LocalBoxStream;
use serde::Deserialize;
use tokio::sync::Mutex;
use tokio::task::{AbortHandle, JoinHandle};
use tokio_util::sync::CancellationToken;

use crate::error::{Error, Result};
use crate::filters::Sound;
use crate::player::{LoadOptions, Player, Upcoming};
use crate::sse::ServerEvent;
use crate::tasks::spawn_now;
use crate::types::{Command, CommandType, ErrorCode, OutputMode, PlaybackState, Problem, Report};

/// What the log says of the connection: the window shows it by these.
pub const READY: &str = "Ready: choose this player under Play on in JSMusicDB.";
pub const CONNECTED_AGAIN: &str = "Connected again.";
pub const NO_CONNECTION: &str = "No connection:";

pub trait ReceiverServer {
    fn events(&self) -> LocalBoxStream<'static, Result<ServerEvent>>;
    fn register(&self) -> LocalBoxFuture<'static, Result<()>>;
    fn unregister(&self) -> LocalBoxFuture<'static, Result<()>>;
    fn report(&self, report: Report) -> LocalBoxFuture<'static, Result<()>>;
}

pub struct ReceiverOptions {
    pub server: Rc<dyn ReceiverServer>,
    /// The app wants the device shared, or not.
    pub switch_to: Box<dyn Fn(OutputMode) -> LocalBoxFuture<'static, Result<()>>>,
    /// The collection changed on the server.
    pub rescanned: Box<dyn Fn()>,
    pub log: Rc<dyn Fn(&str)>,
    pub report_every: Duration,
    /// The server drops a player it hasn't heard from in 90 seconds.
    pub heartbeat: Duration,
    pub reconnect: Duration,
}

impl ReceiverOptions {
    pub fn new(server: Rc<dyn ReceiverServer>) -> Self {
        Self {
            server,
            switch_to: Box::new(|_| Box::pin(async { Ok(()) })),
            rescanned: Box::new(|| {}),
            log: Rc::new(|_| {}),
            report_every: Duration::from_secs(5),
            heartbeat: Duration::from_secs(20),
            reconnect: Duration::from_secs(3),
        }
    }
}

/// Puts the player in the app's "Play on" list, and does what the app asks.
pub struct Receiver {
    me: Weak<Self>,
    options: ReceiverOptions,
    player: OnceCell<Rc<Player>>,
    /// Whether another device plays here now.
    controlled: Cell<bool>,
    /// Commands run one after the other, in the order they came.
    turn: Mutex<()>,
    sent: RefCell<Option<(PlaybackState, Instant)>>,
}

/// Stops when the connection does.
struct Heartbeat(AbortHandle);

impl Drop for Heartbeat {
    fn drop(&mut self) {
        self.0.abort();
    }
}

#[derive(Deserialize)]
struct Envelope<T> {
    data: T,
}

#[derive(Deserialize)]
struct Scan {
    status: Option<String>,
}

impl Receiver {
    pub fn new(options: ReceiverOptions) -> Rc<Self> {
        Rc::new_cyclic(|me| Self {
            me: me.clone(),
            options,
            player: OnceCell::new(),
            controlled: Cell::new(false),
            turn: Mutex::new(()),
            sent: RefCell::new(None),
        })
    }

    fn me(&self) -> Rc<Self> {
        self.me.upgrade().expect("it is only made as an Rc")
    }

    fn log(&self, message: &str) {
        (self.options.log)(message);
    }

    pub fn attach(&self, player: Rc<Player>) {
        let _ = self.player.set(player);
    }

    /// Until `stop`, or the server signs the player out.
    pub async fn run(&self, stop: CancellationToken) -> Result<()> {
        let mut lost = false;
        // said once, until it is back
        let mut told = false;
        while !stop.is_cancelled() {
            let end = tokio::select! {
                biased;
                () = stop.cancelled() => break,
                end = self.listen(&mut lost, &mut told) => end,
            };
            if let Err(error) = end {
                if error.signed_out {
                    return Err(error);
                }
                if !told {
                    self.log(&format!("{NO_CONNECTION} {error} Trying again."));
                    told = true;
                }
            }
            lost = true;
            tokio::select! {
                () = stop.cancelled() => {}
                () = tokio::time::sleep(self.options.reconnect) => {}
            }
        }
        let _ = self.options.server.unregister().await;
        Ok(())
    }

    /// For as long as the connection holds.
    async fn listen(&self, lost: &mut bool, told: &mut bool) -> Result<()> {
        let server = &self.options.server;
        let mut events = server.events();
        let mut _heartbeat = None;
        while let Some(event) = events.next().await {
            let ServerEvent { event, data } = event?;
            match event.as_str() {
                "open" => {
                    server.register().await?;
                    self.log(if *lost { CONNECTED_AGAIN } else { READY });
                    *lost = false;
                    *told = false;
                    _heartbeat = Some(self.heartbeat());
                }
                "playback.command" => {
                    let command: Envelope<Command> = serde_json::from_str(&data)?;
                    self.handle(command.data);
                }
                "library.scan-progress" => {
                    let scan: Envelope<Scan> = serde_json::from_str(&data)?;
                    if scan.data.status.as_deref() == Some("ready") {
                        (self.options.rescanned)();
                    }
                }
                _ => {}
            }
        }
        Ok(())
    }

    fn heartbeat(&self) -> Heartbeat {
        let me = self.me();
        let beating = tokio::task::spawn_local(async move {
            loop {
                tokio::time::sleep(me.options.heartbeat).await;
                if let Err(error) = me.options.server.register().await {
                    me.log(&error.message);
                }
            }
        });
        Heartbeat(beating.abort_handle())
    }

    /// The player's state changed: the server hears of it while it is controlled.
    pub fn changed(&self, state: PlaybackState) {
        if !self.controlled.get() {
            return;
        }
        let loaded_all = |state: &PlaybackState| {
            state.buffered_ms.is_some() && state.buffered_ms == state.duration_ms
        };
        let known = self.sent.borrow().as_ref().is_some_and(|(last, at)| {
            // often within a second: not 5 seconds late
            loaded_all(last) == loaded_all(&state)
                && last.transport == state.transport
                && last.track_id == state.track_id
                && at.elapsed() < self.options.report_every
        });
        if known {
            return;
        }
        let me = self.me();
        spawn_now(async move {
            me.report(Report {
                request_id: None,
                error: None,
                state,
            })
            .await;
        });
    }

    /// Takes its turn; waiting for it is only for who wants to know.
    pub fn handle(&self, command: Command) -> JoinHandle<()> {
        let me = self.me();
        tokio::task::spawn_local(async move {
            let _turn = me.turn.lock().await;
            me.run_command(command).await;
        })
    }

    async fn run_command(&self, command: Command) {
        let Some(player) = self.player.get() else {
            return;
        };
        let (request_id, kind) = (command.request_id.clone(), command.kind);
        let error = self.carry_out(player, command).await.err().map(|error| {
            self.log(&error.message);
            Problem {
                code: error.code.unwrap_or(ErrorCode::InternalError),
                message: error.message,
            }
        });
        if kind == CommandType::Stop {
            self.controlled.set(false);
        }
        self.report(Report {
            request_id: Some(request_id),
            error,
            state: player.state(),
        })
        .await;
    }

    async fn carry_out(&self, player: &Player, command: Command) -> Result<()> {
        let sound = match command.sound {
            None => None,
            Some(sound) => Some(
                serde_json::from_value::<Sound>(sound)
                    .ok()
                    .filter(Sound::is_in_range)
                    .ok_or_else(|| Error::new("The sound is out of range."))?,
            ),
        };
        let upcoming = Upcoming {
            next: command.next,
            playlist: command.playlist,
        };
        // also while nothing plays
        if command.kind == CommandType::Output {
            return match command.mode {
                Some(mode) => (self.options.switch_to)(mode).await,
                None => Ok(()),
            };
        }
        if command.kind == CommandType::Load {
            self.controlled.set(true);
        }
        if !self.controlled.get() {
            // after a restart the server still thinks it plays here
            return match command.kind {
                CommandType::Stop | CommandType::Next | CommandType::Sound => Ok(()),
                _ => Err(Error::coded(
                    ErrorCode::TakenOver,
                    "Nothing plays here any more.",
                )),
            };
        }
        match command.kind {
            CommandType::Load => {
                let id = command
                    .track_id
                    .ok_or_else(|| Error::coded(ErrorCode::MediaNotFound, "No track to play."))?;
                self.log(&match command.from {
                    Some(from) if !from.is_empty() => format!("Playing from {from}."),
                    _ => "Playing.".into(),
                });
                player
                    .load(
                        &id,
                        LoadOptions {
                            position_ms: command.position_ms.unwrap_or(0.0),
                            autoplay: command.autoplay.unwrap_or(true),
                            upcoming,
                            sound,
                        },
                    )
                    .await
            }
            CommandType::Sound => player.set_sound(sound).await,
            CommandType::Next => player.set_upcoming(upcoming).await,
            CommandType::Play => player.play().await,
            CommandType::Pause => player.pause().await,
            CommandType::Stop => player.stop().await,
            CommandType::Seek => player.seek(command.position_ms.unwrap_or(0.0)).await,
            CommandType::Output | CommandType::Unknown => Ok(()),
        }
    }

    async fn report(&self, report: Report) {
        *self.sent.borrow_mut() = Some((report.state.clone(), Instant::now()));
        if let Err(error) = self.options.server.report(report).await {
            self.log(&error.message);
        }
    }
}
