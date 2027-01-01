use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::rc::{Rc, Weak};
use std::time::{Duration, Instant};

use futures_util::future::LocalBoxFuture;
use serde_json::{Value, json};
use tokio::sync::oneshot;
use tokio::time::{sleep, timeout_at};

use crate::collection::{Track, to_ms};
use crate::error::{Error, Result};
use crate::filters::{Settings, Sound, band_commands, equalizer, fading, filters, same_bands};
use crate::mpv::{Mpv, MpvEvent, Reply, Signal, Target, loadfile_has_index};
use crate::tasks::spawn_now;
use crate::types::{ErrorCode, HandoverPlaylist, PlaybackState, Transport};

/// Where the player gets its music.
pub trait Library {
    /// None for a track that is not in the collection.
    fn track(&self, id: &str) -> LocalBoxFuture<'static, Result<Option<Rc<Track>>>>;
    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>>;
}

pub struct PlayerOptions {
    pub mpv: Rc<dyn Mpv>,
    pub library: Rc<dyn Library>,
    /// The state changed, or the time moved on.
    pub changed: Box<dyn Fn(PlaybackState)>,
    pub log: Box<dyn Fn(&str)>,
    /// How long before a track ends the next one is handed to mpv, in ms.
    pub ahead_ms: i64,
    /// How long a track may take to start: the server waits 5 seconds.
    pub start: Duration,
    /// The sound may be changed, as with ReplayGain: no longer bit for bit.
    pub shared: bool,
    /// How long to wait for a device that is in use, after a switch. The mixer
    /// of Linux keeps a device for 5 seconds after its last sound.
    pub busy: Duration,
    pub retry: Duration,
}

impl PlayerOptions {
    pub fn new(mpv: Rc<dyn Mpv>, library: Rc<dyn Library>) -> Self {
        Self {
            mpv,
            library,
            changed: Box::new(|_| {}),
            log: Box::new(|_| {}),
            ahead_ms: 60_000,
            start: Duration::from_secs(4),
            shared: false,
            busy: Duration::from_secs(8),
            retry: Duration::from_millis(500),
        }
    }
}

/// What plays after a track.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Upcoming {
    pub next: Option<Vec<String>>,
    pub playlist: Option<HandoverPlaylist>,
}

#[derive(Clone, Debug)]
pub struct LoadOptions {
    pub position_ms: f64,
    pub autoplay: bool,
    pub upcoming: Upcoming,
    pub sound: Option<Sound>,
}

impl Default for LoadOptions {
    fn default() -> Self {
        Self {
            position_ms: 0.0,
            autoplay: true,
            upcoming: Upcoming::default(),
            sound: None,
        }
    }
}

/// What goes on playing once the device is open in another way.
#[derive(Clone)]
struct Resume {
    id: String,
    position_ms: f64,
    paused: bool,
    upcoming: Upcoming,
    sound: Option<Sound>,
}

/// A track as mpv has it in its list.
#[derive(Clone)]
struct Entry {
    track: Rc<Track>,
    /// Tries after it broke off, since it last played well.
    retries: u32,
    /// What it plays with.
    settings: Settings,
    /// Its equalizer as mpv made it: commands may have changed it since.
    eq: String,
    /// It changed while it played: the filters are not those of `settings`.
    changed: bool,
}

/// Who asked for a track, and wants to know that it plays.
struct Waiting {
    id: u64,
    answer: oneshot::Sender<Result<()>>,
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Replace,
    Append,
}

const PLAYED_WELL_MS: f64 = 5000.0;
const LAST_PACKET_MS: i64 = 500;
/// The gain for a track without ReplayGain, in dB: the same as in the app.
const UNTAGGED_GAIN: f64 = -11.0;
/// This close to the end of a track, the next one stays with mpv as it is.
const KEEP_NEXT_MS: i64 = 5000;
/// How long a fade of 50 ms takes to get through mpv's filters.
const FADED: Duration = Duration::from_millis(120);

#[derive(Default)]
struct State {
    /// By mpv's id of the entry in its list.
    entries: HashMap<i64, Entry>,
    /// The entry mpv is at.
    current_id: Option<i64>,
    next_id: Option<i64>,
    /// The ids of the tracks after the current one.
    upcoming: Vec<String>,
    /// Counts up when what follows changes: work for the old list stops.
    generation: u64,
    queueing: bool,
    /// The album that plays as a whole, at its album gain.
    album: Option<String>,
    /// As the app has it; one that doesn't say gets ReplayGain.
    sound: Option<Sound>,
    /// The current track ended before the next one was there.
    over: bool,
    paused: bool,
    /// Whether the current entry makes sound, or could.
    ready: bool,
    failed: bool,
    /// In the file, in seconds.
    time: f64,
    /// How far mpv has loaded the file, in seconds.
    cached: Option<f64>,
    started_at: f64,
    waiting: Option<Waiting>,
    /// What mpv said went wrong with the audio device, since the track started.
    device_errors: Vec<String>,
    loadfile_has_index: bool,
    shared: bool,
    /// Set while the device is opened in another way.
    resume: Option<Resume>,
    /// Count up: an older switch or load gives way.
    switches: u64,
    loads: u64,
}

impl State {
    fn current(&self) -> Option<&Entry> {
        self.entries.get(&self.current_id?)
    }

    fn forget(&mut self) {
        self.over = false;
        self.generation += 1;
        self.entries.clear();
        self.current_id = None;
        self.next_id = None;
        self.upcoming.clear();
        self.ready = false;
        self.paused = false;
        self.time = 0.0;
    }

    fn playback(&self) -> PlaybackState {
        if let Some(resume) = &self.resume {
            return PlaybackState {
                track_id: Some(resume.id.clone()),
                position_ms: Some(resume.position_ms.round() as i64),
                ..PlaybackState::only(if resume.paused {
                    Transport::Paused
                } else {
                    Transport::Transitioning
                })
            };
        }
        let Some(Entry { track, .. }) = self.current() else {
            return PlaybackState::only(if self.failed {
                Transport::Error
            } else {
                Transport::Stopped
            });
        };
        let start = track.start.unwrap_or(0.0);
        let duration_ms = track.length_ms();
        let position_ms = to_ms(self.time - start).max(0);
        PlaybackState {
            transport: if self.paused {
                Transport::Paused
            } else if self.ready {
                Transport::Playing
            } else {
                Transport::Transitioning
            },
            track_id: Some(track.id.clone()),
            position_ms: Some(duration_ms.map_or(position_ms, |end| position_ms.min(end))),
            duration_ms,
            buffered_ms: self.cached.map(|cached| {
                let ms = to_ms(cached - start).max(0);
                match duration_ms {
                    // mpv's is where the last packet starts, a bit before the end
                    Some(end) if ms > end - LAST_PACKET_MS => end,
                    _ => ms,
                }
            }),
        }
    }

    /// The tracks after `id`: from the whole playlist when there is one.
    fn follow(&mut self, id: &str, Upcoming { next, playlist }: &Upcoming) {
        if let Some(HandoverPlaylist { track_ids, index }) = playlist {
            // the player may be a track further than the other device knows
            let at = track_ids.iter().skip(*index).position(|each| each == id);
            if let Some(at) = at {
                self.upcoming = track_ids[index + at + 1..].to_vec();
                return;
            }
        }
        self.upcoming = next.clone().unwrap_or_default();
        // the same: the list can still begin with the track that plays
        if playlist.is_none() && self.upcoming.first().is_some_and(|first| first == id) {
            self.upcoming.remove(0);
        }
    }

    fn settings(&self, track: &Track) -> Settings {
        if !self.shared {
            return Settings::default();
        }
        let eq = self
            .sound
            .as_ref()
            .and_then(|sound| sound.equalizer.as_ref());
        Settings {
            gain: self.gain(track) + eq.map_or(0.0, |eq| eq.preamp),
            balance: self.sound.as_ref().map_or(0.0, |sound| sound.balance),
            bands: eq.map(|eq| eq.bands.clone()).unwrap_or_default(),
        }
    }

    /// ReplayGain in dB, and never louder than the file, as in the app.
    fn gain(&self, track: &Track) -> f64 {
        if self.sound.as_ref().is_some_and(|sound| !sound.replay_gain) {
            return 0.0;
        }
        let whole = track.album.is_some() && track.album == self.album;
        let gain = if whole {
            track.album_gain
        } else {
            track.track_gain
        };
        gain.unwrap_or(UNTAGGED_GAIN).min(0.0)
    }
}

/// Plays tracks through mpv, one after the other without a gap: mpv gets the
/// next one while the current one plays, and moves on to it by itself.
///
/// mpv can answer, and tell what happens, while it is given a command: the
/// state is never borrowed then.
pub struct Player {
    me: Weak<Self>,
    options: PlayerOptions,
    state: RefCell<State>,
}

impl Player {
    pub fn new(options: PlayerOptions) -> Rc<Self> {
        let player = Rc::new_cyclic(|me| Self {
            me: me.clone(),
            state: RefCell::new(State {
                loadfile_has_index: true,
                shared: options.shared,
                ..State::default()
            }),
            options,
        });
        let me = player.me.clone();
        player.options.mpv.listen(Rc::new(move |signal| {
            let Some(player) = me.upgrade() else { return };
            match signal {
                Signal::Event(event) => player.on_event(event),
                Signal::Exit => player.on_exit(),
            }
        }));
        player
    }

    fn me(&self) -> Rc<Self> {
        self.me.upgrade().expect("it is only made as an Rc")
    }

    fn log(&self, message: &str) {
        (self.options.log)(message);
    }

    fn changed(&self) {
        (self.options.changed)(self.state());
    }

    fn command(&self, args: Value) -> LocalBoxFuture<'static, Result<Value>> {
        self.command_with(args, None)
    }

    fn command_with(
        &self,
        args: Value,
        reply: Option<Reply>,
    ) -> LocalBoxFuture<'static, Result<Value>> {
        let Value::Array(args) = args else {
            unreachable!("a command is a list")
        };
        self.options.mpv.command(args, reply)
    }

    /// Something plays, or is paused.
    pub fn loaded(&self) -> bool {
        let state = self.state.borrow();
        state.current().is_some() || state.resume.is_some()
    }

    pub fn state(&self) -> PlaybackState {
        self.state.borrow().playback()
    }

    /// Resolves once it plays, or is ready when it is not to start.
    pub async fn load(&self, id: &str, options: LoadOptions) -> Result<()> {
        if self.state.borrow().resume.is_none() {
            return self.load_now(id, options).await;
        }
        // the device is on its way: this is what it opens for now
        self.state.borrow_mut().resume = Some(Resume {
            id: id.into(),
            position_ms: options.position_ms,
            paused: !options.autoplay,
            upcoming: options.upcoming,
            sound: options.sound,
        });
        self.changed();
        Ok(())
    }

    async fn load_now(&self, id: &str, options: LoadOptions) -> Result<()> {
        let LoadOptions {
            position_ms,
            autoplay,
            upcoming,
            sound,
        } = options;
        let mine = {
            let mut state = self.state.borrow_mut();
            state.loads += 1;
            state.generation += 1;
            state.over = false;
            state.loads
        };
        let track = self.find(id).await?;
        let url = self.options.library.media_url(&track.path).await?;
        let album = self.whole_album(&track, &upcoming).await?;
        {
            let mut state = self.state.borrow_mut();
            state.album = album;
            state.sound = sound;
        }
        self.ensure_mpv().await?;
        {
            let mut state = self.state.borrow_mut();
            state.follow(id, &upcoming);
            state.device_errors.clear();
            state.failed = false;
            state.paused = !autoplay;
        }
        self.command(json!(["set_property", "pause", !autoplay]))
            .await?;
        if mine != self.state.borrow().loads {
            return Err(another_track());
        }
        let started = self.started();
        let start = track.start.unwrap_or(0.0) + position_ms / 1000.0;
        if let Err(error) = self.add(&track, &url, Mode::Replace, start).await {
            self.fail(error);
        }
        started.await
    }

    /// What plays after the current track, without touching that one.
    pub async fn set_upcoming(&self, upcoming: Upcoming) -> Result<()> {
        if let Some(resume) = &mut self.state.borrow_mut().resume {
            resume.upcoming = upcoming;
            return Ok(());
        }
        let Some(playing) = self.current_track() else {
            return Ok(());
        };
        let album = self.whole_album(&playing, &upcoming).await?;
        // it may have moved on, or stopped
        let Some(track) = self.current_track() else {
            return Ok(());
        };
        {
            let mut state = self.state.borrow_mut();
            state.album = album;
            state.generation += 1;
            let before = state.upcoming.first().cloned();
            state.follow(&track.id, &upcoming);
            if state.upcoming.first() == before.as_ref() {
                return Ok(());
            }
        }
        self.drop_next().await?;
        self.queue_next();
        Ok(())
    }

    /// How the music sounds from now on, on a shared device.
    pub async fn set_sound(&self, sound: Option<Sound>) -> Result<()> {
        {
            let mut state = self.state.borrow_mut();
            if let Some(resume) = &mut state.resume {
                resume.sound = sound;
                return Ok(());
            }
            if !state.shared || state.current().is_none() {
                return Ok(());
            }
            state.sound = sound;
        }
        self.adjust().await?;
        {
            let state = self.state.borrow();
            let next = state.next_id.and_then(|id| state.entries.get(&id));
            if next.is_none_or(|next| next.settings == state.settings(&next.track)) {
                return Ok(());
            }
            let now = state.playback();
            // too late to hand it over anew without a gap: it changes once it plays
            if now.duration_ms.unwrap_or(0) - now.position_ms.unwrap_or(0) < KEEP_NEXT_MS {
                return Ok(());
            }
        }
        self.drop_next().await?;
        self.queue_next();
        Ok(())
    }

    /// Opens the device in another way. What plays goes on from where it was;
    /// `back` is how it plays when that fails, and the answer is why.
    pub async fn switch_to(&self, target: Target, back: Target) -> Option<String> {
        let mine = {
            let mut state = self.state.borrow_mut();
            state.switches += 1;
            state.loads += 1;
            if state.resume.is_none()
                && let Some(current) = state.current()
            {
                state.resume = Some(Resume {
                    id: current.track.id.clone(),
                    position_ms: state.playback().position_ms.unwrap_or(0) as f64,
                    paused: state.paused,
                    upcoming: Upcoming {
                        next: Some(state.upcoming.clone()),
                        playlist: None,
                    },
                    sound: state.sound.clone(),
                });
            }
            state.forget();
            state.switches
        };
        self.changed();
        let error = self.open(target, mine).await.err()?;
        if mine != self.state.borrow().switches {
            return None;
        }
        self.log(&error.message);
        if let Err(again) = self.open(back, mine).await
            && mine == self.state.borrow().switches
        {
            self.state.borrow_mut().resume = None;
            self.broken(again);
        }
        Some(error.message)
    }

    async fn open(&self, target: Target, mine: u64) -> Result<()> {
        self.state.borrow_mut().shared = target.shared;
        self.options.mpv.retarget(target).await;
        let until = Instant::now() + self.options.busy;
        loop {
            let tried = {
                let state = self.state.borrow();
                match &state.resume {
                    Some(resume) if mine == state.switches => resume.clone(),
                    _ => return Ok(()),
                }
            };
            let loaded = self
                .load_now(
                    &tried.id,
                    LoadOptions {
                        position_ms: tried.position_ms,
                        autoplay: !tried.paused,
                        upcoming: tried.upcoming.clone(),
                        sound: tried.sound.clone(),
                    },
                )
                .await;
            if mine != self.state.borrow().switches {
                return Ok(());
            }
            if let Err(error) = loaded {
                if !error.busy || Instant::now() > until {
                    return Err(error);
                }
                sleep(self.options.retry).await;
                continue;
            }
            let now = self
                .state
                .borrow_mut()
                .resume
                .take_if(|now| now.id == tried.id);
            let Some(now) = now else { continue };
            // what was asked for while it opened
            if now.upcoming != tried.upcoming {
                self.set_upcoming(now.upcoming).await?;
            }
            if now.sound != tried.sound {
                self.set_sound(now.sound).await?;
            }
            if now.position_ms != tried.position_ms {
                self.seek(now.position_ms).await?;
            }
            if now.paused != tried.paused {
                self.set_paused(now.paused).await?;
            }
            self.changed();
        }
    }

    fn current_track(&self) -> Option<Rc<Track>> {
        let state = self.state.borrow();
        state.current().map(|entry| entry.track.clone())
    }

    fn is_at(&self, id: i64) -> bool {
        self.state.borrow().current_id == Some(id)
    }

    /// Changes the current track to how it should sound by now.
    async fn adjust(&self) -> Result<()> {
        let (id, track, from, to, eq, paused) = {
            let mut state = self.state.borrow_mut();
            let (Some(id), Some(entry)) = (state.current_id, state.current().cloned()) else {
                return Ok(());
            };
            let to = state.settings(&entry.track);
            if entry.settings == to {
                return Ok(());
            }
            if let Some(entry) = state.entries.get_mut(&id) {
                entry.settings = to.clone();
                entry.changed = true;
            }
            (id, entry.track, entry.settings, to, entry.eq, state.paused)
        };
        let rate = track.sample_rate;
        if same_bands(&from.bands, &to.bands) {
            self.filter(&fading(&from, &to, &eq)).await?;
            for command in band_commands(&from.bands, &to.bands, rate) {
                if self.is_at(id) {
                    self.command(json!(command)).await?;
                }
            }
        } else {
            // other filters start from nothing: in silence that is not heard
            if !paused {
                self.filter(&fading(&from, &from.silent(), &eq)).await?;
                sleep(FADED).await;
            }
            let eq = equalizer(&to.bands, rate);
            if let Some(entry) = self.state.borrow_mut().entries.get_mut(&id) {
                entry.eq.clone_from(&eq);
            }
            if self.is_at(id) {
                self.filter(&fading(&to.silent(), &to, &eq)).await?;
            }
        }
        // mpv was at the next track already: that one got it
        if !self.is_at(id) {
            self.settle().await?;
        }
        Ok(())
    }

    /// Gives the current track its filters without what changed them.
    async fn settle(&self) -> Result<()> {
        let filter = {
            let mut state = self.state.borrow_mut();
            let Some(entry) = state.current_id.and_then(|id| state.entries.get_mut(&id)) else {
                return Ok(());
            };
            let rate = entry.track.sample_rate;
            entry.changed = false;
            entry.eq = equalizer(&entry.settings.bands, rate);
            filters(&entry.settings, rate)
        };
        self.filter(&filter).await
    }

    /// For the file that plays only: the next one has its own.
    async fn filter(&self, filter: &str) -> Result<()> {
        self.command(json!(["set_property", "file-local-options/af", filter]))
            .await?;
        Ok(())
    }

    /// Takes the next track back from mpv, unless it just started.
    async fn drop_next(&self) -> Result<()> {
        let Some(id) = self.state.borrow().next_id else {
            return Ok(());
        };
        let me = self.me();
        // all but the current one
        self.command_with(
            json!(["playlist-clear"]),
            Some(Box::new(move |_| {
                let mut state = me.state.borrow_mut();
                if state.next_id == Some(id) {
                    state.entries.remove(&id);
                    state.next_id = None;
                }
            })),
        )
        .await?;
        Ok(())
    }

    pub async fn play(&self) -> Result<()> {
        self.set_paused(false).await
    }

    pub async fn pause(&self) -> Result<()> {
        self.set_paused(true).await
    }

    /// Stops, and lets go of the device.
    pub async fn stop(&self) -> Result<()> {
        {
            let mut state = self.state.borrow_mut();
            // a switch has nothing to go on with any more
            if state.resume.take().is_some() {
                state.switches += 1;
            }
            state.loads += 1;
            state.forget();
            state.failed = false;
        }
        let _ = self.command(json!(["stop"])).await;
        self.changed();
        Ok(())
    }

    pub async fn seek(&self, position_ms: f64) -> Result<()> {
        let resumes = match &mut self.state.borrow_mut().resume {
            Some(resume) => {
                resume.position_ms = position_ms;
                true
            }
            None => false,
        };
        if resumes {
            self.changed();
            return Ok(());
        }
        let Some((start, changed)) = self
            .state
            .borrow()
            .current()
            .map(|entry| (entry.track.start.unwrap_or(0.0), entry.changed))
        else {
            return Ok(());
        };
        // mpv makes its filters anew after this, as they were at first
        if changed {
            self.settle().await?;
        }
        let seconds = start + position_ms / 1000.0;
        self.command(json!(["seek", seconds, "absolute+exact"]))
            .await?;
        self.state.borrow_mut().time = seconds;
        self.changed();
        Ok(())
    }

    async fn set_paused(&self, paused: bool) -> Result<()> {
        let resumes = match &mut self.state.borrow_mut().resume {
            Some(resume) => {
                resume.paused = paused;
                true
            }
            None => false,
        };
        if !resumes {
            self.command(json!(["set_property", "pause", paused]))
                .await?;
            self.state.borrow_mut().paused = paused;
        }
        self.changed();
        Ok(())
    }

    async fn ensure_mpv(&self) -> Result<()> {
        let prepare = async {
            self.options.mpv.start().await?;
            self.command(json!(["observe_property", 1, "time-pos"]))
                .await?;
            self.command(json!(["observe_property", 2, "demuxer-cache-time"]))
                .await?;
            self.command(json!(["request_log_messages", "error"]))
                .await?;
            self.command(json!(["get_property", "mpv-version"])).await
        };
        let version = prepare
            .await
            .map_err(|error| Error::coded(ErrorCode::TargetUnavailable, error.message))?;
        self.state.borrow_mut().loadfile_has_index = loadfile_has_index(&version);
        Ok(())
    }

    async fn find(&self, id: &str) -> Result<Rc<Track>> {
        self.options.library.track(id).await?.ok_or_else(|| {
            Error::coded(
                ErrorCode::MediaNotFound,
                "The track is not in the collection.",
            )
        })
    }

    /// The album of `track` when all that plays with it is of that one.
    async fn whole_album(
        &self,
        track: &Track,
        Upcoming { next, playlist }: &Upcoming,
    ) -> Result<Option<String>> {
        let Some(album) = track.album.as_ref().filter(|_| self.state.borrow().shared) else {
            return Ok(None);
        };
        let ids = playlist.as_ref().map(|playlist| &playlist.track_ids);
        let mut ids: HashSet<&String> = ids.or(next.as_ref()).into_iter().flatten().collect();
        ids.remove(&track.id);
        if ids.is_empty() {
            // the last one of an album stays as loud as the rest of it
            let same = self.state.borrow().album.as_ref() == Some(album);
            return Ok(same.then(|| album.clone()));
        }
        for id in ids {
            let other = self.options.library.track(id).await?;
            if other.is_none_or(|other| other.album.as_ref() != Some(album)) {
                return Ok(None);
            }
        }
        Ok(Some(album.clone()))
    }

    /// Gives mpv a track, from `start` in its file.
    fn add(
        &self,
        track: &Rc<Track>,
        url: &str,
        mode: Mode,
        start: f64,
    ) -> LocalBoxFuture<'static, Result<Value>> {
        let (settings, has_index) = {
            let state = self.state.borrow();
            (state.settings(track), state.loadfile_has_index)
        };
        let filter = filters(&settings, track.sample_rate);
        let mut options = Vec::new();
        if start > 0.0 {
            options.push(format!("start={}", cut(start)));
        }
        if let Some(end) = track.end {
            options.push(format!("end={}", cut(end)));
        }
        // a filter, not mpv's volume: that one also changes what is still in the
        // buffer of the track before
        if !filter.is_empty() {
            // with its length, as it has commas of its own
            options.push(format!("af=%{}%{filter}", filter.len()));
        }
        let options = options.join(",");
        let name = match mode {
            Mode::Replace => "replace",
            Mode::Append => "append-play",
        };
        let args = if has_index {
            json!(["loadfile", url, name, -1, options])
        } else {
            json!(["loadfile", url, name, options])
        };
        let entry = Entry {
            eq: equalizer(&settings.bands, track.sample_rate),
            track: track.clone(),
            retries: 0,
            settings,
            changed: false,
        };
        let me = self.me();
        let reply = move |data: &Value| {
            let Some(id) = data["playlist_entry_id"].as_i64() else {
                return;
            };
            {
                let mut state = me.state.borrow_mut();
                if mode == Mode::Replace {
                    state.entries.clear();
                    state.next_id = None;
                    state.ready = false;
                    state.time = start;
                    state.cached = None;
                    state.started_at = start;
                    state.current_id = Some(id);
                } else {
                    state.next_id = Some(id);
                }
                state.entries.insert(id, entry);
            }
            if mode == Mode::Replace {
                me.changed();
            }
        };
        self.command_with(args, Some(Box::new(reply)))
    }

    /// Hands mpv the next track, once the current one is near its end.
    fn queue_next(&self) {
        let (id, generation, current) = {
            let mut state = self.state.borrow_mut();
            let (Some(current), Some(id)) = (state.current_id, state.upcoming.first().cloned())
            else {
                return;
            };
            if state.current().is_none()
                || !state.ready
                || state.next_id.is_some()
                || state.queueing
            {
                return;
            }
            let now = state.playback();
            if now
                .duration_ms
                .is_some_and(|end| end - now.position_ms.unwrap_or(0) > self.options.ahead_ms)
            {
                return;
            }
            state.queueing = true;
            (id, state.generation, current)
        };
        let me = self.me();
        spawn_now(async move {
            let fresh = || me.state.borrow().generation == generation;
            let result = async {
                let track = me.find(&id).await?;
                let url = me.options.library.media_url(&track.path).await?;
                if !fresh() || !me.is_at(current) {
                    return Ok(false);
                }
                // also when the current one ends just now: then it starts at once
                let start = track.start.unwrap_or(0.0);
                me.add(&track, &url, Mode::Append, start).await?;
                Ok::<_, Error>(true)
            }
            .await;
            me.state.borrow_mut().queueing = false;
            match result {
                Ok(true) => {}
                Err(error) if fresh() => {
                    me.log(&format!("Skipped a track: {error}"));
                    // the server can still play it when this one ends, if it finds it
                    me.state.borrow_mut().upcoming.clear();
                }
                _ => return,
            }
            let go_on = {
                let state = me.state.borrow();
                state.over && state.next_id.is_none()
            };
            if go_on {
                me.go_on();
            } else {
                me.queue_next();
            }
        });
    }

    /// Resolves once the track that is to come plays.
    fn started(&self) -> impl Future<Output = Result<()>> + use<> {
        let (answer, answered) = oneshot::channel();
        let id = self.state.borrow().loads;
        let before = self
            .state
            .borrow_mut()
            .waiting
            .replace(Waiting { id, answer });
        if let Some(before) = before {
            let _ = before.answer.send(Err(another_track()));
        }
        let until = tokio::time::Instant::now() + self.options.start;
        let me = self.me();
        async move {
            match timeout_at(until, answered).await {
                Ok(Ok(result)) => result,
                Ok(Err(_)) => Ok(()),
                // slow, but on its way: the state says so
                Err(_) => {
                    me.state
                        .borrow_mut()
                        .waiting
                        .take_if(|waiting| waiting.id == id);
                    Ok(())
                }
            }
        }
    }

    fn answer(&self, result: Result<()>) {
        let waiting = self.state.borrow_mut().waiting.take();
        if let Some(waiting) = waiting {
            let _ = waiting.answer.send(result);
        }
    }

    fn fail(&self, error: Error) {
        self.answer(Err(error));
    }

    fn on_exit(&self) {
        self.log("mpv stopped; it starts again with the next track.");
        {
            let mut state = self.state.borrow_mut();
            state.forget();
            state.failed = true;
        }
        self.fail(Error::coded(
            ErrorCode::InternalError,
            "The player stopped.",
        ));
        self.changed();
    }

    fn on_event(&self, event: MpvEvent) {
        match event.event.as_str() {
            "start-file" => {
                let next = self.state.borrow().next_id;
                if let Some(next) = next
                    && event.playlist_entry_id == Some(next)
                {
                    self.moved_on(next);
                }
            }
            "playback-restart" => {
                let (current, sure) = {
                    let state = self.state.borrow();
                    let sure = state.ready && state.device_errors.is_empty();
                    (state.current().is_some(), sure)
                };
                // mpv says it plays, also without a device to play on
                if current && sure {
                    self.plays();
                } else if current {
                    let me = self.me();
                    spawn_now(async move { me.check_device().await });
                }
            }
            "property-change" => match event.name.as_deref() {
                Some("time-pos") => {
                    if let Some(time) = event.data.as_f64() {
                        self.moved(time);
                    }
                }
                Some("demuxer-cache-time") => self.loaded_to(event.data.as_f64()),
                _ => {}
            },
            "log-message" => {
                let text = event.text.unwrap_or_default();
                let log = format!("mpv: {}", text.trim());
                if event.prefix.is_some_and(|prefix| prefix.starts_with("ao")) && !text.is_empty() {
                    self.state.borrow_mut().device_errors.push(text);
                }
                self.log(&log);
            }
            "end-file" => {
                let current = self.state.borrow().current_id;
                if current.is_some() && event.playlist_entry_id == current {
                    self.ended(event);
                }
            }
            _ => {}
        }
    }

    fn plays(&self) {
        self.state.borrow_mut().ready = true;
        self.answer(Ok(()));
        self.changed();
        self.queue_next();
    }

    /// mpv's errors can come later than this, and need not be the end.
    async fn check_device(&self) {
        let id = self.state.borrow().current_id;
        let output = self.command(json!(["get_property", "current-ao"])).await;
        let same = || self.state.borrow().current_id == id;
        if !same() || self.state.borrow().current().is_none() {
            return;
        }
        if output.is_ok_and(|output| output.as_str().is_some_and(|name| !name.is_empty())) {
            self.state.borrow_mut().device_errors.clear();
            self.plays();
            return;
        }
        // the reason may still be on its way
        if self.state.borrow().device_errors.is_empty() {
            sleep(Duration::from_millis(50)).await;
        }
        if same() {
            self.device_failed();
        }
    }

    fn moved(&self, time: f64) {
        {
            let mut state = self.state.borrow_mut();
            if !state.ready || state.current().is_none() {
                return;
            }
            state.time = time;
            if (time - state.started_at) * 1000.0 > PLAYED_WELL_MS
                && let Some(entry) = state.current_id.and_then(|id| state.entries.get_mut(&id))
            {
                entry.retries = 0;
            }
        }
        self.changed();
        self.queue_next();
    }

    /// It has none between two files.
    fn loaded_to(&self, time: Option<f64>) {
        let tell = {
            let mut state = self.state.borrow_mut();
            state.cached = time;
            time.is_some() && state.ready && state.current().is_some()
        };
        if tell {
            self.changed();
        }
    }

    /// mpv went on to the next track by itself, without a gap.
    fn moved_on(&self, id: i64) {
        {
            let mut state = self.state.borrow_mut();
            state.over = false;
            if let Some(before) = state.current_id {
                state.entries.remove(&before);
            }
            state.current_id = Some(id);
            state.next_id = None;
            if !state.upcoming.is_empty() {
                state.upcoming.remove(0);
            }
            state.generation += 1;
            state.ready = true;
            state.device_errors.clear();
            state.time = state
                .current()
                .and_then(|entry| entry.track.start)
                .unwrap_or(0.0);
            state.cached = None;
            state.started_at = state.time;
        }
        self.changed();
        // the sound changed when it was with mpv already
        let me = self.me();
        spawn_now(async move {
            if let Err(error) = me.adjust().await {
                me.log(&error.message);
            }
        });
    }

    fn ended(
        &self,
        MpvEvent {
            reason, file_error, ..
        }: MpvEvent,
    ) {
        let Some(current) = self.state.borrow().current().cloned() else {
            return;
        };
        match reason.as_deref() {
            Some("eof") => {
                let go_on = {
                    let mut state = self.state.borrow_mut();
                    // with a next track, start-file comes at once
                    if state.next_id.is_some() {
                        return;
                    }
                    state.over = true;
                    // it may be on its way to mpv
                    !state.queueing
                };
                if go_on {
                    self.go_on();
                }
            }
            Some("error") => {
                let why = file_error.unwrap_or_else(|| "unknown".into());
                if why.to_lowercase().contains("audio output") {
                    self.device_failed();
                } else if current.retries < 2 {
                    let me = self.me();
                    spawn_now(async move { me.retry(current).await });
                } else {
                    self.broken(Error::coded(
                        ErrorCode::MediaNotReachable,
                        format!("The track could not be played ({why})."),
                    ));
                }
            }
            _ => {}
        }
    }

    /// The next one was not in time for mpv: it plays now, after a short gap.
    fn go_on(&self) {
        let (upcoming, sound) = {
            let state = self.state.borrow();
            (state.upcoming.clone(), state.sound.clone())
        };
        let Some((next, rest)) = upcoming.split_first() else {
            self.state.borrow_mut().forget();
            self.changed();
            return;
        };
        let options = LoadOptions {
            upcoming: Upcoming {
                next: Some(rest.to_vec()),
                playlist: None,
            },
            sound,
            ..LoadOptions::default()
        };
        let (me, next) = (self.me(), next.clone());
        spawn_now(async move {
            if let Err(error) = me.load(&next, options).await {
                me.broken(error);
            }
        });
    }

    fn device_failed(&self) {
        let errors = std::mem::take(&mut self.state.borrow_mut().device_errors).join(" ");
        drop(self.command(json!(["stop"])));
        self.broken(Error {
            busy: is_busy(&errors),
            ..Error::coded(ErrorCode::TargetUnavailable, device_message(&errors))
        });
    }

    /// The address was over, or the connection: again from where it was.
    async fn retry(&self, Entry { track, retries, .. }: Entry) {
        let (generation, time) = {
            let state = self.state.borrow();
            (state.generation, state.time)
        };
        let fresh = || self.state.borrow().generation == generation;
        self.log(&format!("Loading \"{}\" again.", track.title));
        let result = async {
            let url = self.options.library.media_url(&track.path).await?;
            if !fresh() {
                return Ok(());
            }
            self.add(&track, &url, Mode::Replace, time).await?;
            let mut state = self.state.borrow_mut();
            if let Some(again) = state.current_id.and_then(|id| state.entries.get_mut(&id)) {
                again.retries = retries + 1;
            }
            Ok::<_, Error>(())
        }
        .await;
        if let Err(error) = result
            && fresh()
        {
            self.broken(error);
        }
    }

    fn broken(&self, error: Error) {
        // the one that asked for the track says it
        if self.state.borrow().waiting.is_none() {
            self.log(&error.message);
        }
        {
            let mut state = self.state.borrow_mut();
            state.forget();
            state.failed = true;
        }
        self.fail(error);
        self.changed();
    }
}

fn another_track() -> Error {
    Error::coded(ErrorCode::InternalError, "Another track started.")
}

/// mpv rounds a time down to a sample. One that falls right on a sample could
/// end up on either side of it, and play that sample twice or not at all: a
/// microsecond later, less than half a sample, it cannot.
fn cut(seconds: f64) -> String {
    format!("{:.9}", seconds + 1e-6)
}

/// ALSA says "Device or resource busy", Windows AUDCLNT_E_DEVICE_IN_USE.
fn is_busy(errors: &str) -> bool {
    let errors = errors.to_lowercase();
    ["busy", "in use", "in_use"]
        .iter()
        .any(|each| errors.contains(each))
}

fn device_message(errors: &str) -> &'static str {
    if is_busy(errors) {
        "The audio device is in use by another program."
    } else if errors.to_uppercase().contains("EXCLUSIVE_MODE_NOT_ALLOWED") {
        "Windows does not let a program have the audio device to itself: allow it in the sound settings of the device."
    } else {
        "The audio device could not be opened."
    }
}
