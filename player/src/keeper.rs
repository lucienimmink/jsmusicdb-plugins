//! Keeps the window, the icon in the tray and the player together. Each is a
//! process of its own: the player needs no screen, the window takes no memory
//! while it is closed, and neither takes the other along when it fails.
//!
//! The window only shows a `State`, and says what the user wants with an `Ask`.

use std::path::PathBuf;
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncWriteExt, BufReader};
use tokio::process::ChildStdin;
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};
use tokio::task::{JoinHandle, spawn_local};
use tokio::time::{MissedTickBehavior, interval, sleep};
use tokio_util::sync::CancellationToken;

use crate::autostart::{
    Starts, add_to_menu, autostart, autostart_off, autostart_window, start_apart, starts,
    stop_service,
};
use crate::config::{
    Config, Dac, Output, WindowSettings, change, output_of, read_config, server_origin, taken,
    with_output, write_config,
};
use crate::devices::{before, list_dacs};
use crate::error::{Error, Result};
use crate::lock::{SHOW, STOP, lock_and_hear, say, window_lock};
use crate::receiver::{CONNECTED_AGAIN, NO_CONNECTION, READY};
use crate::server::sign_in;
use crate::setup::{dac_label, short};
use crate::system::{VERSION, command, from_package, prefers_dark, program};
use crate::tray::Tray;
use crate::update::{DOWNLOADS, find_update, releases};

/// What the program is started with for the window itself, and for the player
/// that belongs to it.
pub const WINDOW_PART: &str = "--window-part";
pub const PLAYER_PART: &str = "--player-part";
/// The player's exit code when a newer version is in its place.
pub const UPDATED: i32 = 75;

/// How long the player may take to stop.
const STOPS: Duration = Duration::from_secs(10);
/// How long until it is tried once more, after it failed.
const AGAIN: Duration = Duration::from_secs(10);
const LOOK: Duration = Duration::from_secs(2);

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Device {
    /// Of the player for it, or the device's own while it has none.
    pub id: String,
    pub description: String,
    /// In the app's "Play on" list.
    pub name: String,
    pub chosen: bool,
    pub shared: bool,
    /// Whether it is on.
    pub here: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub enum Runs {
    #[default]
    No,
    /// It has no connection with the server, or not yet.
    Waiting,
    Yes,
    Failed,
}

/// All that the window shows.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct State {
    pub version: String,
    /// Empty when nobody signed in yet.
    pub server: String,
    pub devices: Vec<Device>,
    pub auto_update: bool,
    pub autostart: bool,
    pub background: bool,
    pub tray: bool,
    /// Whether this desktop has a tray.
    pub has_tray: bool,
    pub runs: Runs,
    /// The last thing the player said.
    pub says: String,
    /// What went wrong with what the user asked.
    pub error: String,
    pub busy: bool,
    /// How many times the window was asked to come to the front.
    pub front: u32,
    /// What the desktop prefers, where the window does not know it by itself.
    pub dark: Option<bool>,
    /// Installed with a .deb or .rpm, which does not update itself.
    pub packaged: bool,
    /// A newer version for that, when there is one.
    pub newer: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub enum Ask {
    SignIn {
        server: String,
        name: String,
        password: String,
    },
    Devices(Vec<Device>),
    /// Look which devices are on.
    Look,
    /// The page with the newest version.
    Download,
    AutoUpdate(bool),
    Autostart(bool),
    Background(bool),
    Tray(bool),
}

pub enum Event {
    Ask(Ask),
    Show,
    Quit,
    HasTray(bool),
    Newer(String),
    WindowClosed,
    /// From the player with this number.
    Said(u32, String),
    Failed(u32, String),
    Ended(u32, Option<i32>),
    Again(u32),
}

pub type Events = UnboundedSender<Event>;

/// The devices to choose from: those with a player, and the others that are on.
pub fn choices(outputs: &[Output], dacs: &[Dac], computer: &str) -> Vec<Device> {
    let chosen = outputs.iter().map(|output| {
        let dac = dacs.iter().find(|dac| dac.is_of(output));
        Device {
            id: output.client_id.clone(),
            description: dac.map_or_else(|| output.device.clone(), dac_label),
            name: output.name.clone(),
            chosen: true,
            shared: output.shared,
            here: dac.is_some(),
        }
    });
    let others = dacs
        .iter()
        .filter(|dac| output_of(outputs, dac).is_none())
        .map(|dac| Device {
            id: id_of(dac),
            description: dac_label(dac),
            name: if outputs.is_empty() {
                computer.into()
            } else {
                before(&dac.description, ',').into()
            },
            chosen: false,
            shared: false,
            here: true,
        });
    chosen.chain(others).collect()
}

fn id_of(dac: &Dac) -> String {
    let name = dac.exclusive.as_ref().or(dac.shared.as_ref());
    name.cloned().unwrap_or_default()
}

/// The players for what the user chose. One that stays keeps all but its name.
pub fn chosen(outputs: &[Output], dacs: &[Dac], devices: &[Device]) -> Result<Vec<Output>> {
    let mut result: Vec<Output> = Vec::new();
    for device in devices.iter().filter(|device| device.chosen) {
        let name = short(&device.name);
        if name.is_empty() {
            return Err(Error::new(format!("{} needs a name.", device.description)));
        }
        if result.iter().any(|output| output.name == name) {
            return Err(taken(&name));
        }
        if let Some(output) = outputs.iter().find(|output| output.client_id == device.id) {
            result.push(Output {
                name,
                ..output.clone()
            });
        } else if let Some(dac) = dacs.iter().find(|dac| id_of(dac) == device.id) {
            result = with_output(&result, &name, dac)?;
        } else {
            return Err(Error::new(format!(
                "{} is no longer there.",
                device.description
            )));
        }
    }
    Ok(result)
}

/// A line of the player's log, without the time.
fn without_time(line: &str) -> &str {
    line.split_once("  ").map_or(line, |(_, message)| message)
}

fn read_lines(
    from: impl AsyncRead + Unpin + 'static,
    to: impl Fn(String) + 'static,
) -> JoinHandle<()> {
    spawn_local(async move {
        let mut lines = BufReader::new(from).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            to(line);
        }
    })
}

/// The player, when it belongs to the window.
struct Engine {
    number: u32,
    stop: CancellationToken,
    done: JoinHandle<()>,
}

impl Engine {
    fn start(number: u32, events: &Events) -> Result<Self> {
        let mut child = command(program())
            .arg(PLAYER_PART)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let stop = CancellationToken::new();
        let (said, failed) = (events.clone(), events.clone());
        let reading = [
            read_lines(child.stdout.take().expect("asked for"), move |line| {
                let _ = said.send(Event::Said(number, line));
            }),
            read_lines(child.stderr.take().expect("asked for"), move |line| {
                let _ = failed.send(Event::Failed(number, line));
            }),
        ];
        let (events, stopping) = (events.clone(), stop.clone());
        let done = spawn_local(async move {
            // it stops when this closes, also when this program is killed
            let input = child.stdin.take();
            let ended = tokio::select! {
                status = child.wait() => Some(status),
                () = stopping.cancelled() => None,
            };
            drop(input);
            let status = match ended {
                Some(status) => status,
                None => match tokio::time::timeout(STOPS, child.wait()).await {
                    Ok(status) => status,
                    Err(_) => {
                        let _ = child.start_kill();
                        child.wait().await
                    }
                },
            };
            for each in reading {
                let _ = each.await;
            }
            let code = status.ok().and_then(|status| status.code());
            let _ = events.send(Event::Ended(number, code));
        });
        Ok(Self { number, stop, done })
    }

    async fn stop(self) {
        self.stop.cancel();
        let _ = self.done.await;
    }
}

/// How it ended.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum End {
    Quit,
    /// A newer version is there: start that, with or without its window.
    Updated {
        open: bool,
    },
}

struct Keeper {
    file: PathBuf,
    events: Events,
    state: State,
    /// What the window has, so it only gets what changed.
    sent: Option<State>,
    window: Option<ChildStdin>,
    engine: Option<Engine>,
    engines: u32,
    tray: Option<Tray>,
    dacs: Vec<Dac>,
}

impl Keeper {
    fn config(&self) -> Result<Config> {
        Ok(read_config(&self.file)?.unwrap_or_default())
    }

    /// What is in the settings file and in the system now.
    async fn refresh(&mut self) -> Result<()> {
        let config = self.config()?;
        let window = config.window.unwrap_or_default();
        let starts = starts().await;
        let computer = gethostname::gethostname().to_string_lossy().into_owned();
        self.state.devices = choices(&config.outputs, &self.dacs, &computer);
        self.state.server = config.account.server;
        self.state.auto_update = config.auto_update != Some(false);
        self.state.autostart = starts.is_some();
        // one that started with the computer before there was a window
        self.state.background = window.background.unwrap_or(starts == Some(Starts::Player));
        self.state.tray = window.tray != Some(false);
        Ok(())
    }

    fn set(&self, edit: impl FnOnce(&mut WindowSettings)) -> Result<()> {
        change(&self.file, |config| {
            edit(config.window.get_or_insert_default());
        })
    }

    async fn send(&mut self) {
        let Some(window) = &mut self.window else {
            return;
        };
        if self.sent.as_ref() == Some(&self.state) {
            return;
        }
        let Ok(mut line) = serde_json::to_string(&self.state) else {
            return;
        };
        line.push('\n');
        // closed: its end says so too
        let _ = window.write_all(line.as_bytes()).await;
        self.sent = Some(self.state.clone());
    }

    async fn open(&mut self) -> Result<()> {
        if self.window.is_some() {
            self.state.front += 1;
            return Ok(());
        }
        self.state.dark = prefers_dark().await;
        let mut child = command(program())
            .arg(WINDOW_PART)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        self.window = child.stdin.take();
        self.sent = None;
        let events = self.events.clone();
        let asks = events.clone();
        let reading = read_lines(child.stdout.take().expect("asked for"), move |line| {
            if let Ok(ask) = serde_json::from_str(&line) {
                let _ = asks.send(Event::Ask(ask));
            }
        });
        spawn_local(async move {
            let _ = reading.await;
            let _ = child.wait().await;
            let _ = events.send(Event::WindowClosed);
        });
        self.look_for_newer();
        // the devices may have changed since the last time
        self.send().await;
        self.look().await
    }

    fn look_for_newer(&self) {
        if !self.state.packaged || !self.state.auto_update {
            return;
        }
        let events = self.events.clone();
        spawn_local(async move {
            if let Ok(Some(release)) = find_update(VERSION, &releases()).await {
                let _ = events.send(Event::Newer(release.version));
            }
        });
    }

    async fn look(&mut self) -> Result<()> {
        self.dacs = list_dacs().await?;
        self.refresh().await
    }

    fn ready(&self) -> bool {
        !self.state.server.is_empty() && self.state.devices.iter().any(|device| device.chosen)
    }

    async fn start(&mut self) -> Result<()> {
        if !self.ready() {
            return Ok(());
        }
        self.state.says.clear();
        if self.state.background {
            // it may have been started just now
            for _ in 0..10 {
                if say(&self.file, "").await {
                    return Ok(());
                }
                sleep(Duration::from_millis(100)).await;
            }
            if self.state.autostart {
                autostart().await?;
            } else {
                start_apart()?;
            }
        } else if self.engine.is_none() {
            self.engines += 1;
            self.engine = Some(Engine::start(self.engines, &self.events)?);
            self.state.runs = Runs::Waiting;
        }
        Ok(())
    }

    /// Stops the player, whoever started it.
    async fn stop(&mut self) -> Result<()> {
        if let Some(engine) = self.engine.take() {
            engine.stop().await;
        }
        self.state.runs = Runs::No;
        if !self.state.background || !say(&self.file, STOP).await {
            return Ok(());
        }
        for tries in 0..50 {
            if !say(&self.file, "").await {
                return Ok(());
            }
            if tries == 25 {
                stop_service().await;
            }
            sleep(Duration::from_millis(200)).await;
        }
        Err(Error::new(
            "The player that runs now does not stop. Close its window, and try again.",
        ))
    }

    /// The same player, or another one, with what the settings are now.
    async fn change_how(&mut self, edit: impl AsyncFnOnce(&mut Self) -> Result<()>) -> Result<()> {
        self.stop().await?;
        let done = edit(self).await;
        self.refresh().await?;
        let started = self.start().await;
        done.and(started)
    }

    async fn background(&mut self, on: bool) -> Result<()> {
        let starts = self.state.autostart;
        self.change_how(async |this| {
            this.set(|window| window.background = Some(on))?;
            if !starts {
                return Ok(());
            }
            // what starts with the computer is the other one from now on; the
            // player itself is switched on by `start`
            if on {
                autostart_window(false).await?;
                autostart().await.map(drop)
            } else {
                autostart_off().await?;
                autostart_window(true).await
            }
        })
        .await
    }

    async fn autostart(&mut self, on: bool) -> Result<()> {
        if !self.state.background {
            return autostart_window(on).await;
        }
        // it may start with the computer without the window knowing it chose so
        self.change_how(async |this| {
            this.set(|window| window.background = Some(true))?;
            if on {
                autostart().await.map(drop)
            } else {
                autostart_off().await.map(drop)
            }
        })
        .await
    }

    async fn sign_in(&mut self, server: &str, name: &str, password: &str) -> Result<()> {
        let account = sign_in(&server_origin(server)?, name.trim(), password).await?;
        self.change_how(async |this| {
            let mut config = this.config()?;
            config.account = account;
            write_config(&config, &this.file)
        })
        .await
    }

    async fn ask(&mut self, ask: Ask) -> Result<()> {
        match ask {
            Ask::SignIn {
                server,
                name,
                password,
            } => self.sign_in(&server, &name, &password).await?,
            Ask::Devices(devices) => {
                // wrong ones are said before the music stops
                let outputs = chosen(&self.config()?.outputs, &self.dacs, &devices)?;
                self.change_how(async |this| change(&this.file, |config| config.outputs = outputs))
                    .await?;
            }
            Ask::Look => self.look().await?,
            Ask::Download => {
                let mut opening = command("xdg-open").arg(DOWNLOADS).spawn()?;
                // dropped, it would be stopped
                spawn_local(async move { opening.wait().await });
            }
            Ask::AutoUpdate(on) => change(&self.file, |config| {
                config.auto_update = (!on).then_some(false);
            })?,
            Ask::Autostart(on) => self.autostart(on).await?,
            Ask::Background(on) => self.background(on).await?,
            Ask::Tray(on) => self.set(|window| window.tray = Some(on))?,
        }
        self.refresh().await?;
        self.show_tray().await;
        Ok(())
    }

    async fn show_tray(&mut self) {
        if !self.state.tray {
            if let Some(tray) = self.tray.take() {
                tray.hide().await;
            }
        } else if self.tray.is_none() {
            self.tray = Tray::show(&self.events).await;
        }
    }

    /// Whether the window can go while the rest stays.
    fn stays(&self) -> bool {
        self.state.tray && self.state.has_tray
    }

    /// How it ends, when this ends it.
    async fn on(&mut self, event: Event) -> Option<End> {
        let current = self.engine.as_ref().map(|engine| engine.number);
        match event {
            Event::Ask(ask) => {
                self.state.error.clear();
                self.state.busy = true;
                self.send().await;
                if let Err(error) = self.ask(ask).await {
                    self.state.error = error.message;
                }
                self.state.busy = false;
            }
            Event::Show => {
                if let Err(error) = self.open().await {
                    self.state.error = error.message;
                }
            }
            Event::Newer(version) => self.state.newer = version,
            Event::HasTray(has) => self.state.has_tray = has,
            Event::Quit => return Some(End::Quit),
            Event::WindowClosed => {
                self.window = None;
                if !self.stays() {
                    return Some(End::Quit);
                }
            }
            Event::Said(number, line) if current == Some(number) => {
                let line = without_time(&line);
                if line.contains(NO_CONNECTION) {
                    self.state.runs = Runs::Waiting;
                } else if [READY, CONNECTED_AGAIN]
                    .iter()
                    .any(|text| line.ends_with(text))
                {
                    self.state.runs = Runs::Yes;
                }
                self.state.says = line.into();
            }
            Event::Failed(number, line) if current == Some(number) => {
                self.state.runs = Runs::Failed;
                self.state.says = line;
            }
            Event::Ended(number, code) if current == Some(number) => {
                self.engine = None;
                if code == Some(UPDATED) {
                    return Some(End::Updated {
                        open: self.window.is_some(),
                    });
                }
                self.state.runs = Runs::Failed;
                let events = self.events.clone();
                spawn_local(async move {
                    sleep(AGAIN).await;
                    let _ = events.send(Event::Again(number));
                });
            }
            Event::Again(number) if self.engine.is_none() && self.engines == number => {
                if let Err(error) = self.start().await {
                    self.state.says = error.message;
                }
            }
            _ => {}
        }
        None
    }

    async fn tick(&mut self) {
        if self.window.is_none() || self.engine.is_some() {
            return;
        }
        if say(&self.file, "").await {
            self.state.runs = Runs::Yes;
        } else if self.state.runs == Runs::Yes {
            self.state.runs = Runs::No;
        }
    }

    async fn run(&mut self, mut incoming: UnboundedReceiver<Event>, hidden: bool) -> Result<End> {
        self.refresh().await?;
        self.show_tray().await;
        if !hidden {
            self.open().await.unwrap_or_else(|error| {
                self.state.error = error.message;
            });
        }
        if let Err(error) = self.start().await {
            self.state.error = error.message;
        }
        let mut ticks = interval(LOOK);
        ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            self.send().await;
            tokio::select! {
                Some(event) = incoming.recv() => {
                    if let Some(end) = self.on(event).await {
                        return Ok(end);
                    }
                }
                _ = ticks.tick() => self.tick().await,
            }
        }
    }
}

/// Shows the window, and keeps the player going, until the user quits. With
/// `hidden` only the icon in the tray shows.
pub async fn keep(file: PathBuf, hidden: bool, stop: CancellationToken) -> Result<End> {
    let (events, incoming) = unbounded_channel();
    let window = window_lock(&file);
    // started once more: the one that runs shows its window
    if say(&window, if hidden { "" } else { SHOW }).await {
        return Ok(End::Quit);
    }
    let shows = events.clone();
    let lock = lock_and_hear(&window, move |word| {
        if word == SHOW {
            let _ = shows.send(Event::Show);
        }
    })
    .await?;
    add_to_menu();
    let quits = events.clone();
    spawn_local(async move {
        stop.cancelled().await;
        let _ = quits.send(Event::Quit);
    });
    let mut keeper = Keeper {
        file,
        events,
        state: State {
            version: VERSION.into(),
            packaged: from_package(),
            ..State::default()
        },
        sent: None,
        window: None,
        engine: None,
        engines: 0,
        tray: None,
        dacs: Vec::new(),
    };
    let end = keeper.run(incoming, hidden).await;
    // the window closes with its input
    keeper.window = None;
    if let Some(engine) = keeper.engine.take() {
        engine.stop().await;
    }
    if let Some(tray) = keeper.tray.take() {
        tray.hide().await;
    }
    lock.release().await;
    end
}
