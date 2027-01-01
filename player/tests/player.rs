mod common;

use std::cell::RefCell;
use std::collections::HashSet;
use std::rc::Rc;
use std::time::Duration;

use common::{FakeLibrary, FakeMpv, run, settle, track};
use jsmusicdb_player::collection::Track;
use jsmusicdb_player::error::Error;
use jsmusicdb_player::filters::{Band, BandType, Equalizer, Sound};
use jsmusicdb_player::mpv::Target;
use jsmusicdb_player::player::{LoadOptions, Player, PlayerOptions, Upcoming};
use jsmusicdb_player::types::{ErrorCode, HandoverPlaylist, PlaybackState, Transport};
use serde_json::json;
use tokio::task::{JoinHandle, spawn_local};

type States = Rc<RefCell<Vec<PlaybackState>>>;

struct Made {
    mpv: Rc<FakeMpv>,
    player: Rc<Player>,
    states: States,
}

fn make_with(shared: bool, tracks: Vec<Track>) -> Made {
    let mpv = FakeMpv::new();
    let states = States::default();
    let player = Player::new(PlayerOptions {
        shared,
        start: Duration::from_millis(150),
        busy: Duration::from_millis(60),
        retry: Duration::from_millis(5),
        changed: {
            let states = states.clone();
            Box::new(move |state| states.borrow_mut().push(state))
        },
        ..PlayerOptions::new(mpv.clone(), FakeLibrary::new(tracks))
    });
    Made {
        mpv,
        player,
        states,
    }
}

fn make() -> Made {
    make_with(false, ["a", "b", "c", "d"].map(track).to_vec())
}

fn list(ids: &[&str]) -> Vec<String> {
    ids.iter().map(|&id| id.to_owned()).collect()
}

fn next(ids: &[&str]) -> Upcoming {
    Upcoming {
        next: Some(list(ids)),
        playlist: None,
    }
}

fn playlist(ids: &[&str], index: usize) -> Upcoming {
    Upcoming {
        next: None,
        playlist: Some(HandoverPlaylist {
            track_ids: list(ids),
            index,
        }),
    }
}

fn followed_by(upcoming: Upcoming) -> LoadOptions {
    LoadOptions {
        upcoming,
        ..LoadOptions::default()
    }
}

fn plain() -> LoadOptions {
    LoadOptions::default()
}

fn playing(id: &str, position_ms: i64, duration_ms: i64) -> PlaybackState {
    PlaybackState {
        track_id: Some(id.into()),
        position_ms: Some(position_ms),
        duration_ms: Some(duration_ms),
        ..PlaybackState::only(Transport::Playing)
    }
}

fn only(transport: Transport) -> PlaybackState {
    PlaybackState::only(transport)
}

impl Made {
    fn transport(&self) -> Transport {
        self.player.state().transport
    }

    fn plays(&self) -> Option<String> {
        self.player.state().track_id
    }

    /// Loads, without waiting for it.
    fn loading(&self, id: &'static str) -> JoinHandle<Result<(), Error>> {
        let player = self.player.clone();
        spawn_local(async move { player.load(id, plain()).await })
    }
}

#[test]
fn hands_mpv_the_next_track_near_the_end_only_and_moves_on_with_it() {
    run(async {
        let made = make();
        let Made { mpv, player, .. } = &made;
        player
            .load("a", followed_by(next(&["b", "c"])))
            .await
            .unwrap();
        mpv.at(100.0);
        settle().await;
        assert_eq!(mpv.files(), ["a"]);
        mpv.at(141.0);
        settle().await;
        assert_eq!(mpv.files(), ["a", "b"]);
        mpv.end();
        assert_eq!(player.state(), playing("b", 0, 200_000));
        mpv.at(150.0);
        settle().await;
        assert_eq!(mpv.files(), ["b", "c"]);
        mpv.end();
        mpv.end();
        assert_eq!(player.state(), only(Transport::Stopped));
    });
}

#[test]
fn follows_the_whole_playlist_also_past_the_three_next_tracks() {
    run(async {
        let Made { mpv, player, .. } = make();
        let upcoming = Upcoming {
            next: Some(list(&["c"])),
            ..playlist(&["a", "b", "c", "d"], 1)
        };
        player.load("b", followed_by(upcoming)).await.unwrap();
        for next in ["c", "d"] {
            mpv.at(190.0);
            settle().await;
            assert_eq!(mpv.files()[1], next);
            mpv.end();
        }
    });
}

#[test]
fn a_changed_playlist_replaces_the_track_that_waits_not_the_one_that_plays() {
    run(async {
        let Made { mpv, player, .. } = make();
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(190.0);
        settle().await;
        player.set_upcoming(next(&["d", "c"])).await.unwrap();
        settle().await;
        assert_eq!(mpv.files(), ["a", "d"]);
        // the same next track again changes nothing
        let count = mpv.count();
        player.set_upcoming(next(&["d"])).await.unwrap();
        assert_eq!(mpv.count(), count);
        player.set_upcoming(next(&[])).await.unwrap();
        assert_eq!(mpv.files(), ["a"]);
    });
}

#[test]
fn a_playlist_from_before_it_moved_on_goes_on_from_the_track_that_plays() {
    run(async {
        let Made { mpv, player, .. } = make();
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(190.0);
        settle().await;
        mpv.end();
        player
            .set_upcoming(playlist(&["a", "b", "d"], 0))
            .await
            .unwrap();
        mpv.at(190.0);
        settle().await;
        assert_eq!(mpv.files(), ["b", "d"]);
    });
}

fn of_a_cue_sheet() -> Track {
    Track {
        start: Some(60.0),
        end: Some(90.0),
        duration_ms: Some(30_000),
        ..track("a")
    }
}

#[test]
fn tells_how_far_the_track_has_loaded_from_its_own_start() {
    run(async {
        let Made { mpv, player, .. } = make_with(false, vec![of_a_cue_sheet(), track("b")]);
        let loaded = || player.state().buffered_ms;
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        assert_eq!(loaded(), None);
        mpv.cached_to(Some(70.0));
        assert_eq!(loaded(), Some(10_000));
        // mpv loads the whole file
        mpv.cached_to(Some(300.0));
        assert_eq!(loaded(), Some(30_000));
        mpv.at(89.0);
        settle().await;
        mpv.cached_to(None);
        mpv.end();
        assert_eq!(player.state().track_id.as_deref(), Some("b"));
        assert_eq!(loaded(), None);
        mpv.cached_to(Some(199.8));
        assert_eq!(loaded(), Some(200_000));
    });
}

#[test]
fn a_track_of_a_cue_sheet_counts_from_its_own_start() {
    run(async {
        let Made { mpv, player, .. } = make_with(false, vec![of_a_cue_sheet()]);
        let options = LoadOptions {
            position_ms: 5000.0,
            ..plain()
        };
        player.load("a", options).await.unwrap();
        assert_eq!(mpv.options(), ["start=65.000001000,end=90.000001000"]);
        mpv.at(70.0);
        assert_eq!(player.state(), playing("a", 10_000, 30_000));
        player.seek(20_000.0).await.unwrap();
        assert_eq!(
            *mpv.commands.borrow().last().unwrap(),
            [json!("seek"), json!(80.0), json!("absolute+exact")]
        );
    });
}

#[test]
fn loads_without_playing_plays_and_pauses() {
    run(async {
        let made = make();
        let options = LoadOptions {
            autoplay: false,
            ..plain()
        };
        made.player.load("a", options).await.unwrap();
        assert_eq!(made.transport(), Transport::Paused);
        let told = made.mpv.told();
        let at = |what: &str| told.iter().position(|each| each.starts_with(what)).unwrap();
        assert!(at("set_property pause true") < at("loadfile"));
        made.player.play().await.unwrap();
        assert_eq!(made.transport(), Transport::Playing);
        made.player.pause().await.unwrap();
        assert_eq!(made.transport(), Transport::Paused);
    });
}

#[test]
fn says_that_the_device_is_in_use() {
    run(async {
        let made = make();
        let mpv = &made.mpv;
        mpv.plays.set(false);
        let loading = made.loading("a");
        settle().await;
        mpv.output.set(None);
        mpv.says("ao/alsa", "Playback open error: Device or resource busy\n");
        mpv.says("ao", "Failed to initialize audio driver 'alsa'\n");
        mpv.emit(json!({ "event": "playback-restart" }));
        let error = loading.await.unwrap().unwrap_err();
        assert_eq!(error.code, Some(ErrorCode::TargetUnavailable));
        assert_eq!(
            error.message,
            "The audio device is in use by another program."
        );
        assert_eq!(made.player.state(), only(Transport::Error));
        mpv.plays.set(true);
        mpv.output.set(Some("alsa"));
        made.player.load("a", plain()).await.unwrap();
        assert_eq!(made.transport(), Transport::Playing);
    });
}

#[test]
fn says_on_windows_too_why_the_device_does_not_open() {
    run(async {
        for (text, message) in [
            (
                "Error activating device: AUDCLNT_E_DEVICE_IN_USE (0x8889000a)",
                "in use",
            ),
            (
                "Error initializing device: AUDCLNT_E_EXCLUSIVE_MODE_NOT_ALLOWED",
                "allow it in the sound settings",
            ),
            ("Failed to find device '{guid}'", "could not be opened"),
        ] {
            let made = make();
            made.mpv.plays.set(false);
            made.mpv.output.set(None);
            let loading = made.loading("a");
            settle().await;
            made.mpv.says("ao/wasapi", text);
            made.mpv.emit(json!({ "event": "playback-restart" }));
            let error = loading.await.unwrap().unwrap_err();
            assert_eq!(error.code, Some(ErrorCode::TargetUnavailable));
            assert!(error.message.contains(message), "{error}");
        }
    });
}

#[test]
fn plays_on_when_mpv_has_the_device_in_spite_of_an_error() {
    run(async {
        let made = make();
        made.mpv.plays.set(false);
        let loading = made.loading("a");
        settle().await;
        made.mpv
            .says("ao/coreaudio_exclusive", "failed to set hogmode");
        made.mpv.emit(json!({ "event": "playback-restart" }));
        loading.await.unwrap().unwrap();
        assert_eq!(made.transport(), Transport::Playing);
    });
}

#[test]
fn a_track_that_is_slow_to_start_is_no_error() {
    run(async {
        let made = make();
        made.mpv.plays.set(false);
        made.player.load("a", plain()).await.unwrap();
        assert_eq!(made.transport(), Transport::Transitioning);
    });
}

#[test]
fn says_that_mpv_stopped_and_plays_again_after_that() {
    run(async {
        let made = make();
        made.player.load("a", plain()).await.unwrap();
        made.mpv.exit();
        assert_eq!(made.player.state(), only(Transport::Error));
        made.player.load("b", plain()).await.unwrap();
        assert_eq!(made.transport(), Transport::Playing);
    });
}

#[test]
fn talks_to_an_mpv_from_before_0_38_as_well() {
    run(async {
        let Made { mpv, player, .. } = make();
        mpv.version.set("mpv 0.37.0");
        player.load("a", plain()).await.unwrap();
        let commands = mpv.commands.borrow();
        let load = commands.iter().find(|args| args[0] == "loadfile").unwrap();
        assert_eq!(load.len(), 4);
    });
}

#[test]
fn a_track_that_breaks_off_goes_on_where_it_was_with_a_new_address() {
    run(async {
        let Made { mpv, player, .. } = make();
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(100.0);
        mpv.end_with("error", Some("loading failed"));
        settle().await;
        assert!(mpv.list.borrow()[0].url.ends_with("?2"));
        assert_eq!(mpv.options(), ["start=100.000001000"]);
        mpv.end_with("error", Some("loading failed"));
        settle().await;
        mpv.end_with("error", Some("loading failed"));
        settle().await;
        assert_eq!(player.state(), only(Transport::Error));
    });
}

#[test]
fn refuses_a_track_that_is_not_in_the_collection_and_one_after_it_is_no_problem() {
    run(async {
        let Made { mpv, player, .. } = make_with(false, vec![track("a")]);
        let error = player.load("x", plain()).await.unwrap_err();
        assert_eq!(error.code, Some(ErrorCode::MediaNotFound));
        player.load("a", followed_by(next(&["x"]))).await.unwrap();
        mpv.at(190.0);
        settle().await;
        mpv.end();
        assert_eq!(player.state(), only(Transport::Stopped));
    });
}

#[test]
fn goes_on_when_a_track_ends_while_the_next_one_is_on_its_way() {
    run(async {
        let made = make();
        let Made { mpv, player, .. } = &made;
        // known to mpv only after the first one is over
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(199.0);
        assert_eq!(mpv.files(), ["a"]);
        mpv.end();
        settle().await;
        assert_eq!(made.plays().as_deref(), Some("b"));
        assert_eq!(made.transport(), Transport::Playing);
        let told = mpv.told();
        let loads = told.iter().filter(|each| each.contains("/b.flac"));
        assert_eq!(loads.count(), 1, "once");
        mpv.end();
        settle().await;
        assert_eq!(player.state(), only(Transport::Stopped));
    });
}

#[test]
fn hears_of_a_device_in_use_also_when_mpv_says_it_late() {
    run(async {
        let made = make();
        made.mpv.output.set(None);
        let loading = made.loading("a");
        settle().await;
        made.mpv
            .says("ao/alsa", "Playback open error: Device or resource busy");
        let error = loading.await.unwrap().unwrap_err();
        assert!(error.message.contains("in use"), "{error}");
    });
}

fn volume(db: &str) -> String {
    format!("@gain:lavfi=[volume={db}dB,aformat=sample_fmts=dblp]")
}

fn gain(db: &str) -> String {
    format!("af=%{}%{}", volume(db).len(), volume(db))
}

fn of_album(id: &str, track_gain: f64) -> Track {
    Track {
        album: Some("x".into()),
        album_gain: Some(-7.0),
        track_gain: Some(track_gain),
        ..track(id)
    }
}

fn with_gain(id: &str, track_gain: f64) -> Track {
    Track {
        track_gain: Some(track_gain),
        ..track(id)
    }
}

fn replay_gain(on: bool) -> Option<Sound> {
    Some(Sound {
        replay_gain: on,
        balance: 0.0,
        equalizer: None,
    })
}

#[test]
fn with_replay_gain_an_album_plays_at_its_album_gain_to_the_last_track() {
    run(async {
        let tracks = vec![of_album("a", -5.0), of_album("b", -9.0)];
        let Made { mpv, player, .. } = make_with(true, tracks);
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(190.0);
        settle().await;
        assert_eq!(mpv.options(), [gain("-7.00"), gain("-7.00")]);
        mpv.end();
        player.set_upcoming(next(&[])).await.unwrap();
        player.load("b", plain()).await.unwrap();
        assert_eq!(mpv.options(), [gain("-7.00")]);
    });
}

fn of_three_albums(second: f64) -> Vec<Track> {
    let album = |name: &str| Some(name.to_owned());
    vec![
        of_album("a", -5.0),
        Track {
            album: album("y"),
            ..with_gain("b", second)
        },
        Track {
            album: album("z"),
            ..track("c")
        },
    ]
}

#[test]
fn with_replay_gain_other_tracks_play_at_their_own_never_louder() {
    run(async {
        let Made { mpv, player, .. } = make_with(true, of_three_albums(3.0));
        let mut options = Vec::new();
        for (i, id) in ["a", "b", "c"].into_iter().enumerate() {
            let list = playlist(&["a", "b", "c"], i);
            player.load(id, followed_by(list)).await.unwrap();
            options.extend(mpv.options());
        }
        assert_eq!(options, [gain("-5.00"), String::new(), gain("-11.00")]);
    });
}

#[test]
fn without_it_a_track_is_left_as_it_is() {
    run(async {
        let Made { mpv, player, .. } = make_with(false, vec![of_album("a", -5.0)]);
        player.load("a", plain()).await.unwrap();
        assert_eq!(mpv.options(), [""]);
    });
}

#[test]
fn follows_the_replay_gain_of_the_app_also_while_it_plays() {
    run(async {
        let Made { mpv, player, .. } = make_with(true, of_three_albums(-3.0));
        let last = || mpv.filters().pop().unwrap();
        let options = LoadOptions {
            sound: replay_gain(false),
            ..followed_by(next(&["b", "c"]))
        };
        player.load("a", options).await.unwrap();
        mpv.at(150.0);
        settle().await;
        assert_eq!(mpv.options(), ["", ""]);

        player.set_sound(replay_gain(true)).await.unwrap();
        settle().await;
        assert!(last().contains("(1.00000000+(-0.43765867)*"), "{}", last());
        let options = mpv.options();
        assert_eq!(options, [String::new(), gain("-3.00")], "the next one too");
        player.set_sound(replay_gain(true)).await.unwrap();
        assert_eq!(mpv.filters().len(), 1, "the same again changes nothing");

        // a seek does not fade again
        player.seek(197_000.0).await.unwrap();
        assert_eq!(last(), volume("-5.00"));
        mpv.at(197.0);

        // too late for the next one: it changes once it plays
        player.set_sound(replay_gain(false)).await.unwrap();
        settle().await;
        assert_eq!(mpv.options(), [String::new(), gain("-3.00")]);
        mpv.end();
        settle().await;
        assert!(last().contains("(0.70794578+(0.29205422)"), "{}", last());

        // an app that does not say it
        player.load("c", plain()).await.unwrap();
        assert_eq!(mpv.options(), [gain("-11.00")]);
    });
}

#[test]
fn keeps_the_sound_when_the_next_track_comes_late() {
    run(async {
        let made = make_with(true, vec![track("a"), track("b")]);
        let options = LoadOptions {
            sound: replay_gain(false),
            ..followed_by(next(&["b"]))
        };
        made.player.load("a", options).await.unwrap();
        made.mpv.end();
        settle().await;
        assert_eq!(made.plays().as_deref(), Some("b"));
        assert_eq!(made.mpv.options(), [""]);
    });
}

#[test]
fn a_device_of_its_own_is_never_touched() {
    run(async {
        let Made { mpv, player, .. } = make_with(false, vec![of_album("a", -5.0)]);
        let options = LoadOptions {
            sound: replay_gain(true),
            ..plain()
        };
        player.load("a", options).await.unwrap();
        let count = mpv.count();
        player.set_sound(replay_gain(true)).await.unwrap();
        assert_eq!(mpv.count(), count);
        assert_eq!(mpv.options(), [""]);
    });
}

#[test]
fn plays_with_the_equalizer_and_the_balance_of_the_app() {
    run(async {
        let first = Track {
            sample_rate: Some(32_000.0),
            ..with_gain("a", -4.0)
        };
        let Made { mpv, player, .. } = make_with(true, vec![first, with_gain("b", -4.0)]);
        let sound = |kind, gain| {
            Some(Sound {
                replay_gain: true,
                balance: 0.0,
                equalizer: Some(Equalizer {
                    preamp: -6.0,
                    bands: vec![Band {
                        kind,
                        frequency: 20_000.0,
                        q: 1.0,
                        gain,
                    }],
                }),
            })
        };
        let options = LoadOptions {
            sound: sound(BandType::Peak, 3.0),
            ..followed_by(next(&["b"]))
        };
        player.load("a", options).await.unwrap();
        // never at half the sample rate or over: mpv would refuse it
        let filters = "@gain:lavfi=[volume=-10.00dB,aformat=sample_fmts=dblp],@eq:lavfi=[equalizer@b0=f=15680.000:t=q:w=1:g=3:r=f64]";
        let wanted = format!("af=%{}%{filters}", filters.len());
        assert!(mpv.told().iter().any(|each| each.ends_with(&wanted)));

        // a value changes in place, and the filter keeps the sound that is in it
        player.set_sound(sound(BandType::Peak, 5.0)).await.unwrap();
        let changed = mpv.told();
        assert!(changed[0].contains("@eq:lavfi=[equalizer@b0="));
        assert!(changed[0].contains(":g=3:"), "{}", changed[0]);
        assert_eq!(changed[1], "af-command eq g 5 equalizer@b0");
        // a seek begins with the newest values
        player.seek(1000.0).await.unwrap();
        assert!(mpv.told()[0].contains(":g=5:"));

        // another type of band: by way of silence
        player.set_sound(sound(BandType::Notch, 3.0)).await.unwrap();
        let swapped = mpv.told();
        assert_eq!(swapped.len(), 2);
        assert!(swapped[0].contains("equalizer@b0"));
        assert!(swapped[1].contains("bandreject@b0"));
    });
}

fn alone() -> Target {
    Target {
        device: "hw".into(),
        shared: false,
    }
}

fn shared() -> Target {
    Target {
        device: "mix".into(),
        shared: true,
    }
}

fn switching() -> Made {
    make_with(false, vec![with_gain("a", -4.0), with_gain("b", -4.0)])
}

impl Made {
    /// Switches, without waiting for it.
    async fn switching(&self, to: Target, back: Target) -> JoinHandle<Option<String>> {
        let player = self.player.clone();
        let switching = spawn_local(async move { player.switch_to(to, back).await });
        tokio::task::yield_now().await;
        switching
    }
}

#[test]
fn goes_on_where_it_was_when_the_device_is_shared_and_has_it_alone_again() {
    run(async {
        let made = switching();
        let Made {
            mpv,
            player,
            states,
        } = &made;
        player.load("a", followed_by(next(&["b"]))).await.unwrap();
        mpv.at(42.0);
        states.borrow_mut().clear();
        assert_eq!(player.switch_to(shared(), alone()).await, None);
        assert_eq!(*mpv.targets.borrow(), [shared()]);
        let options = mpv.options().remove(0);
        assert!(options.starts_with("start=42.0"), "{options}");
        assert!(options.contains("volume=-4.00dB"), "{options}");
        let transports: HashSet<_> = states
            .borrow()
            .iter()
            .map(|state| state.transport)
            .collect();
        assert_eq!(
            transports,
            HashSet::from([Transport::Transitioning, Transport::Playing]),
            "never stopped, which would end it for the app"
        );
        let of_a = |state: &PlaybackState| state.track_id.as_deref() == Some("a");
        assert!(states.borrow().iter().all(of_a));

        // the mixer lets go of the device after a moment
        mpv.busy.set(3);
        player.pause().await.unwrap();
        assert_eq!(player.switch_to(alone(), shared()).await, None);
        assert_eq!(made.transport(), Transport::Paused);
        assert!(!mpv.options()[0].contains("af="), "bit for bit");
        player.play().await.unwrap();
        // and the next track is still the next one
        mpv.at(195.0);
        settle().await;
        assert_eq!(mpv.files(), ["a", "b"]);
    });
}

#[test]
fn goes_back_when_the_device_stays_in_use_and_says_so() {
    run(async {
        let made = switching();
        let Made { mpv, player, .. } = &made;
        player.switch_to(shared(), alone()).await;
        let options = LoadOptions {
            position_ms: 5000.0,
            ..plain()
        };
        player.load("a", options).await.unwrap();
        mpv.busy_with
            .set(Some(|target| if target.shared { 0 } else { u32::MAX }));
        let problem = player.switch_to(alone(), shared()).await.unwrap();
        assert!(problem.contains("in use"), "{problem}");
        assert_eq!(*mpv.targets.borrow(), [shared(), alone(), shared()]);
        assert_eq!(made.transport(), Transport::Playing);
        assert_eq!(player.state().position_ms, Some(5000));
        assert!(mpv.options()[0].contains("volume=-4"));
    });
}

#[test]
fn does_what_is_asked_while_the_device_opens() {
    run(async {
        let made = switching();
        let Made { mpv, player, .. } = &made;
        player.load("a", plain()).await.unwrap();
        mpv.busy.set(4);
        let first = made.switching(shared(), alone()).await;
        player.pause().await.unwrap();
        player.seek(90_000.0).await.unwrap();
        assert_eq!(player.state().position_ms, Some(90_000));
        assert!(!first.is_finished());
        first.await.unwrap();
        assert_eq!(made.transport(), Transport::Paused);
        assert_eq!(player.state().position_ms, Some(90_000));

        mpv.busy.set(4);
        let second = made.switching(alone(), shared()).await;
        settle().await;
        player.load("b", plain()).await.unwrap();
        second.await.unwrap();
        assert_eq!(made.plays().as_deref(), Some("b"));
        assert_eq!(player.state().position_ms, Some(0));

        mpv.busy.set(4);
        let third = made.switching(shared(), alone()).await;
        player.stop().await.unwrap();
        assert_eq!(third.await.unwrap(), None);
        settle().await;
        assert_eq!(made.transport(), Transport::Stopped);
    });
}

#[test]
fn switches_the_device_while_nothing_plays() {
    run(async {
        let made = switching();
        made.player.switch_to(shared(), alone()).await;
        assert_eq!(*made.mpv.targets.borrow(), [shared()]);
        assert_eq!(made.transport(), Transport::Stopped);
        assert!(!made.player.loaded());
    });
}
