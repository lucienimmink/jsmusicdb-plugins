mod common;

use std::cell::{Cell, RefCell};
use std::path::Path;
use std::rc::Rc;

use common::{Request, run, serve, track};
use futures_util::future::LocalBoxFuture;
use futures_util::{FutureExt, StreamExt};
use jsmusicdb_player::collection::{Track, Tracks, parse_collection};
use jsmusicdb_player::config::{
    Account, Config, Dac, Output, change, pair_outputs, path_for, read_config, rename_output,
    save_output, save_tokens, server_origin, with_output, write_config,
};
use jsmusicdb_player::devices::{
    AudioDevice, Sinks, free_device_with, pair_devices, parse_devices, parse_sinks,
};
use jsmusicdb_player::error::{Error, Result};
use jsmusicdb_player::keeper::{choices, chosen};
use jsmusicdb_player::library::{LibrarySource, ServerLibrary};
use jsmusicdb_player::mpv::{Target, loadfile_has_index, mpv_arguments};
use jsmusicdb_player::player::Library;
use jsmusicdb_player::receiver::ReceiverServer;
use jsmusicdb_player::server::{Server, ServerOutput, sign_in};
use jsmusicdb_player::sse::{EventReader, ServerEvent};
use jsmusicdb_player::types::{OutputMode, OutputState, PlaybackState, Report, Transport};
use serde_json::{Value, json};

fn some(text: &str) -> Option<String> {
    Some(text.into())
}

#[test]
fn reads_events_also_when_they_come_in_pieces() {
    let text = ": hi\r\nid: 1\r\nevent: playback.command\r\ndata: {\"a\":\r\ndata: \"é\"}\r\n\r\ndata: x\n\n";
    for size in [1, 2, 7, text.len()] {
        let mut reader = EventReader::default();
        let events: Vec<_> = text
            .as_bytes()
            .chunks(size)
            .flat_map(|piece| reader.push(piece))
            .collect();
        let event = |event: &str, data: &str| ServerEvent {
            event: event.into(),
            data: data.into(),
        };
        assert_eq!(
            events,
            [
                event("playback.command", "{\"a\":\n\"é\"}"),
                event("message", "x")
            ]
        );
    }
}

#[test]
fn reads_the_collection_with_the_tracks_of_a_cue_sheet() {
    let source = json!({
        "version": 2,
        "albums": { "x": {
            "credit": "Band",
            "folder": "Band/Album/",
            "albumgain": -7.4,
            "tracks": [
                { "id": "1", "title": "One", "file": "01.flac", "duration": 1000.4, "trackgain": -6.1 },
                { "id": "2", "title": null, "file": "all.flac", "start": 0, "end": 4.5,
                  "duration": 4500, "trackgain": "odd" },
            ],
        } },
    });
    let tracks = parse_collection(source.to_string().as_bytes()).unwrap();
    assert_eq!(
        *tracks["1"],
        Track {
            id: "1".into(),
            title: "One".into(),
            path: "/Band/Album/01.flac".into(),
            duration_ms: Some(1000),
            album: some("x"),
            track_gain: Some(-6.1),
            album_gain: Some(-7.4),
            ..Track::default()
        }
    );
    assert_eq!(tracks["2"].title, "all.flac");
    assert_eq!(tracks["2"].length_ms(), Some(4500));
    assert_eq!(tracks["2"].track_gain, None);
    for wrong in ["[]", "null", r#"{"version":1,"albums":{}}"#] {
        let error = parse_collection(wrong.as_bytes()).unwrap_err();
        assert!(error.message.contains("format 2"), "{error}");
    }
}

/// A collection that has another track each time it is read.
struct Growing(Cell<usize>);

impl LibrarySource for Growing {
    fn collection(&self) -> LocalBoxFuture<'static, Result<Tracks>> {
        self.0.set(self.0.get() + 1);
        let count = self.0.get();
        let tracks = ["a", "b"].into_iter().take(count);
        let tracks = tracks.map(|id| (id.into(), Rc::new(track(id)))).collect();
        // the third time the server is away
        let answer = if count == 3 {
            Err(Error::new("Away."))
        } else {
            Ok(tracks)
        };
        async { answer }.boxed_local()
    }
    fn media_url(&self, _: &str) -> LocalBoxFuture<'static, Result<String>> {
        async { Ok(String::new()) }.boxed_local()
    }
}

#[test]
fn reads_the_collection_again_for_a_track_that_is_new() {
    run(async {
        let source = Rc::new(Growing(Cell::new(0)));
        let library = Rc::new(ServerLibrary::new(source.clone()));
        let find = async |id| library.track(id).await.map(|track| track.is_some());
        assert_eq!(find("a").await, Ok(true));
        assert_eq!(source.0.get(), 1);
        assert_eq!(find("b").await, Ok(true));
        assert_eq!(source.0.get(), 2);
        assert!(find("c").await.is_err());
        common::settle().await;
        // what failed is not kept
        assert_eq!(find("b").await, Ok(true));
        assert_eq!(source.0.get(), 4);
    });
}

fn device(device: &str, description: &str) -> AudioDevice {
    AudioDevice {
        device: device.into(),
        description: description.into(),
    }
}

#[test]
fn lists_the_devices_themselves_on_each_system() {
    let text = "List of detected audio devices:
  'auto' (Autoselect device)
  'pipewire/x' (Default)
  'alsa/plughw:CARD=II,DEV=0' (DX5 II, USB Audio/Hardware device with all software conversions)
  'alsa/dmix:CARD=II,DEV=0' (DX5 II, USB Audio/Direct sample mixing device)
  'wasapi/{guid}' (Speakers (DX5 II))
  'coreaudio/AppleUSB:1' (DX5 II)";
    let wasapi = device("wasapi/{guid}", "Speakers (DX5 II)");
    assert_eq!(
        parse_devices(text, "linux", false),
        [device("alsa/hw:CARD=II,DEV=0", "DX5 II, USB Audio")]
    );
    assert_eq!(
        parse_devices(text, "windows", false),
        std::slice::from_ref(&wasapi)
    );
    assert_eq!(
        parse_devices(text, "macos", false),
        [device("coreaudio/AppleUSB:1", "DX5 II")]
    );
    // shared: through the system's mixer
    let system = device("auto", "The default device of the system");
    let pulse = "\n  'pulse/x' (DX5 II Headphones)";
    assert_eq!(
        parse_devices(&format!("{text}{pulse}"), "linux", true),
        [system.clone(), device("pipewire/x", "Default")]
    );
    assert_eq!(
        parse_devices(pulse, "linux", true),
        [system.clone(), device("pulse/x", "DX5 II Headphones")]
    );
    assert_eq!(parse_devices(text, "windows", true), [system, wasapi]);
}

#[test]
fn has_a_device_to_itself_unless_it_is_shared() {
    let arguments = |shared| {
        let device = "x".into();
        mpv_arguments(&Target { device, shared }, "s")
    };
    let has = |arguments: &[String], wanted: &str| arguments.iter().any(|each| each == wanted);
    let own = arguments(false);
    assert!(has(&own, "--audio-exclusive=yes"));
    assert!(has(&own, "--gapless-audio=weak"));
    assert!(has(&own, "--audio-client-name=JSMusicDB"));
    let shared = arguments(true);
    assert!(has(&shared, "--audio-exclusive=no"));
    assert!(has(&shared, "--gapless-audio=yes"));
}

#[test]
fn knows_which_mpv_wants_an_index() {
    for (version, wanted) in [
        ("mpv 0.37.0", false),
        ("mpv v0.38.0", true),
        ("mpv v1.0.0", true),
        ("mpv 0.41.0-dev-g1234", true),
        ("mpv git-2026", true),
    ] {
        assert_eq!(loadfile_has_index(&json!(version)), wanted, "{version}");
    }
}

fn dac(description: &str, exclusive: Option<&str>, shared: Option<&str>) -> Dac {
    Dac {
        description: description.into(),
        exclusive: exclusive.map(String::from),
        shared: shared.map(String::from),
    }
}

#[test]
fn finds_each_device_once_for_the_player_alone_and_shared() {
    let text = "
  'pipewire/dx5' (DX5 II Headphones)
  'pipewire/speakers' (Speakers of another make)
  'pipewire/effects' (Easy Effects Sink)
  'alsa/plughw:CARD=II,DEV=0' (DX5 II, USB Audio/Hardware device with all software conversions)
  'alsa/plughw:CARD=PCH,DEV=0' (HDA Intel, Analog/Hardware device with all software conversions)
  'alsa/plughw:CARD=PCH,DEV=3' (HDA Intel, HDMI/Hardware device with all software conversions)
  'wasapi/{guid}' (Speakers (DX5 II))";
    let sinks = json!([
        { "name": "speakers", "properties": { "alsa.id": "PCH", "alsa.device": "0" } },
        { "name": "effects" },
    ]);
    let sinks = parse_sinks(&sinks.to_string()).unwrap();
    let system = dac("The default device of the system", None, Some("auto"));
    let dx5 = dac(
        "DX5 II, USB Audio",
        Some("alsa/hw:CARD=II,DEV=0"),
        Some("pipewire/dx5"),
    );
    let analog = |shared| dac("HDA Intel, Analog", Some("alsa/hw:CARD=PCH,DEV=0"), shared);
    let hdmi = dac("HDA Intel, HDMI", Some("alsa/hw:CARD=PCH,DEV=3"), None);
    let speakers = Some("pipewire/speakers");
    let effects = dac("Easy Effects Sink", None, Some("pipewire/effects"));
    // the DX5 by its name, the speakers as pactl knows their card
    assert_eq!(
        pair_devices(text, "linux", &sinks),
        [
            dx5.clone(),
            analog(speakers),
            hdmi.clone(),
            system.clone(),
            effects.clone()
        ]
    );
    assert_eq!(
        pair_devices(text, "linux", &Sinks::new()),
        [
            dx5,
            analog(None),
            hdmi,
            system.clone(),
            dac("Speakers of another make", None, speakers),
            effects
        ]
    );
    let wasapi = Some("wasapi/{guid}");
    assert_eq!(
        pair_devices(text, "windows", &Sinks::new()),
        [dac("Speakers (DX5 II)", wasapi, wasapi), system]
    );
}

fn output(name: &str, device: &str, shared: bool, other: Option<&str>) -> Output {
    Output {
        name: name.into(),
        device: device.into(),
        shared,
        other: other.map(String::from),
        client_id: name.to_lowercase(),
    }
}

#[test]
fn a_device_that_was_there_twice_becomes_one() {
    let dacs = [dac("DAC", Some("hw"), Some("mix"))];
    let own = output("DAC", "hw", false, None);
    let shared = output("Both", "mix", true, None);
    let system = output("PC", "auto", true, None);
    let paired = [output("DAC", "hw", false, Some("mix")), system.clone()];
    assert_eq!(pair_outputs(&[own, shared.clone(), system], &dacs), paired);
    assert_eq!(pair_outputs(&paired, &[]), paired, "also while it is off");
    // only shared: it stays so, and can be switched
    assert_eq!(
        pair_outputs(&[shared], &dacs),
        [output("Both", "mix", true, Some("hw"))]
    );
    // the same name on Windows
    assert_eq!(
        pair_outputs(
            &[
                output("Both", "w", true, None),
                output("DAC", "w", false, None)
            ],
            &[dac("DAC", Some("w"), Some("w"))],
        ),
        [output("DAC", "w", false, Some("w"))]
    );
}

fn account(jwt: &str, refresh_token: &str) -> Account {
    Account {
        server: "http://x".into(),
        jwt: jwt.into(),
        refresh_token: refresh_token.into(),
    }
}

#[test]
fn keeps_the_tokens_where_only_their_owner_can_read_them() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("sub").join("config.json");
    assert_eq!(read_config(&file).unwrap(), None);
    let mut config = Config {
        account: account("j", "r"),
        outputs: vec![output("x", "null", false, Some("mix"))],
        ..Config::default()
    };
    write_config(&config, &file).unwrap();
    assert_eq!(read_config(&file).unwrap().unwrap(), config);
    // as the versions in Node.js wrote it, which an update finds
    let text = std::fs::read_to_string(&file).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&text).unwrap(),
        json!({
            "server": "http://x",
            "jwt": "j",
            "refreshToken": "r",
            "outputs": [{ "name": "x", "device": "null", "other": "mix", "clientId": "x" }],
        })
    );
    // a device added while the player runs stays
    save_tokens(&account("j2", "r2"), &file).unwrap();
    config.account = account("j2", "r2");
    assert_eq!(read_config(&file).unwrap().unwrap(), config);
    // its name may have changed since the player started
    let switched = Output {
        name: "older".into(),
        ..config.outputs[0].switched().unwrap()
    };
    save_output(&switched, &file).unwrap();
    config.outputs = vec![output("x", "mix", true, Some("null"))];
    assert_eq!(read_config(&file).unwrap().unwrap(), config);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&file).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    let first = json!({
        "server": "http://x", "jwt": "j", "refreshToken": "r", "autoUpdate": false,
        "name": "x", "device": "null", "clientId": "x", "later": [1],
    });
    std::fs::write(&file, first.to_string()).unwrap();
    let read = read_config(&file).unwrap().unwrap();
    let outputs = [output("x", "null", false, None)];
    assert_eq!(read.outputs, outputs, "the first version");
    assert_eq!(read.auto_update, Some(false));
    write_config(&read, &file).unwrap();
    let text = std::fs::read_to_string(&file).unwrap();
    assert!(text.contains("later"), "what it does not know stays");

    let xdg = |name: &str| (name == "XDG_CONFIG_HOME").then(|| "/c".to_owned());
    assert_eq!(
        path_for("linux", xdg),
        Path::new("/c").join("jsmusicdb-player").join("config.json")
    );
}

#[test]
fn adds_a_device_or_names_it_anew_and_keeps_names_apart() {
    let a = dac("A", Some("alsa/a"), Some("mix/a"));
    let b = dac("B", None, Some("mix/b"));
    let one = with_output(&[], "Topping", &a).unwrap();
    let two = with_output(&one, "Cyan 2", &b).unwrap();
    let as_added = |name: &str, device: &str, shared, other, i: usize| Output {
        client_id: two[i].client_id.clone(),
        ..output(name, device, shared, other)
    };
    assert_eq!(
        two,
        [
            as_added("Topping", "alsa/a", false, Some("mix/a"), 0),
            as_added("Cyan 2", "mix/b", true, None, 1),
        ]
    );
    assert_eq!(two[0].client_id.len(), 16);
    assert_ne!(two[0].client_id, two[1].client_id);
    // also when it is shared by now
    let shared = [two[0].switched().unwrap(), two[1].clone()];
    let named = with_output(&shared, "Holo", &a).unwrap();
    assert_eq!(named[0], as_added("Holo", "mix/a", true, Some("alsa/a"), 0));
    let error = with_output(&two, "Topping", &b).unwrap_err();
    assert!(error.message.contains("already"), "{error}");
}

#[test]
fn renames_a_device_and_leaves_the_rest_as_it_is() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("config.json");
    let mut config = Config {
        account: account("j", "r"),
        outputs: vec![
            output("One", "hw", true, Some("mix")),
            output("Two", "w", false, None),
        ],
        ..Config::default()
    };
    write_config(&config, &file).unwrap();
    rename_output("one", "Study", &file).unwrap();
    // the app knows it by its id: that stays
    config.outputs[0].name = "Study".into();
    assert_eq!(read_config(&file).unwrap().unwrap(), config);
    rename_output("one", "Study", &file).unwrap();
    let error = rename_output("one", "Two", &file).unwrap_err();
    assert!(error.message.contains("already"), "{error}");
    assert_eq!(read_config(&file).unwrap().unwrap(), config);
}

#[test]
fn takes_a_servers_address_as_people_type_it() {
    let origin = |text| server_origin(text).unwrap();
    assert_eq!(origin(" nas:16882 "), "http://nas:16882");
    assert_eq!(origin("https://music.example/"), "https://music.example");
    assert!(server_origin("").is_err());
}

#[test]
fn signs_in_with_what_only_the_server_can_read() {
    use base64::Engine;
    use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
    use rsa::traits::PublicKeyParts;

    run(async {
        let key = rsa::PrivateKey::new(&mut rand_core(), 2048).unwrap();
        let text =
            |number: &rsa::BoxedUint| URL_SAFE_NO_PAD.encode(number.to_be_bytes_trimmed_vartime());
        let jwk = json!({ "kty": "RSA", "n": text(key.n()), "e": text(key.e()) });
        let server = serve(move |request| {
            if request.path == "/public-key" {
                return (200, jwk.to_string().into());
            }
            let body = request.json();
            let payload = STANDARD
                .decode(body["encryptedPayload"].as_str().unwrap())
                .unwrap();
            let payload = key.oaep_decrypt::<sha2::Sha512>(&payload).unwrap();
            let payload: Value = serde_json::from_slice(&payload).unwrap();
            if payload == json!({ "name": "é", "password": "p" }) {
                (200, br#"{"jwt":"j","refreshToken":"r"}"#.into())
            } else {
                (401, Vec::new())
            }
        })
        .await;
        let signed_in = sign_in(&server, "é", "p").await.unwrap();
        let wanted = Account {
            server: server.clone(),
            ..account("j", "r")
        };
        assert_eq!(signed_in, wanted);
        let error = sign_in(&server, "é", "wrong").await.unwrap_err();
        assert!(error.message.contains("not right"), "{error}");
    });
}

fn rand_core() -> impl rsa::rand_core::CryptoRng {
    rsa::rand_core::UnwrapErr(getrandom::SysRng)
}

fn open(server: &str) -> Rc<Server> {
    let account = Account {
        server: server.into(),
        ..account("old", "r1")
    };
    Server::new(account, Box::new(|_| Ok(()))).unwrap()
}

#[test]
fn signs_in_anew_once_for_calls_at_the_same_time_and_keeps_its_own_address_for_music() {
    run(async {
        let refreshes = Rc::new(Cell::new(0));
        let counted = refreshes.clone();
        let origin = serve(move |request| {
            if request.path == "/refresh-token" {
                counted.set(counted.get() + 1);
                return (200, br#"{"jwt":"new","refreshToken":"r2"}"#.into());
            }
            if request.header("authorization") != Some("Bearer new") {
                return (401, Vec::new());
            }
            let url = r#"{"url":"http://192.168.1.2:1/api/media/a%20token"}"#;
            (200, url.into())
        })
        .await;
        let saved: Rc<RefCell<Vec<String>>> = Rc::default();
        let keep = saved.clone();
        let account = Account {
            server: origin.clone(),
            ..account("old", "r1")
        };
        let save = move |account: &Account| {
            keep.borrow_mut().push(account.refresh_token.clone());
            Ok(())
        };
        let server = Server::new(account, Box::new(save)).unwrap();
        let (a, b) = tokio::join!(server.media_url("/a"), server.media_url("/b"));
        let wanted = format!("{origin}/api/media/a%20token");
        assert_eq!((a.unwrap(), b.unwrap()), (wanted.clone(), wanted));
        assert_eq!(refreshes.get(), 1);
        assert_eq!(*saved.borrow(), ["r2"]);
    });
}

#[test]
fn hears_that_it_is_signed_out() {
    run(async {
        let server = open(&serve(|_| (401, Vec::new())).await);
        assert!(server.media_url("/a").await.unwrap_err().signed_out);
    });
}

/// Until the server closes the connection.
async fn listen(device: &ServerOutput) -> Vec<ServerEvent> {
    let events: Vec<_> = device.events().collect().await;
    events.into_iter().collect::<Result<_>>().unwrap()
}

type Bodies = Rc<RefCell<Vec<Value>>>;

/// A server that refuses what it does not know.
async fn older(
    method: &'static str,
    knows: impl Fn(&Value) -> bool + 'static,
) -> (Rc<Server>, Bodies) {
    let bodies = Bodies::default();
    let seen = bodies.clone();
    let address = serve(move |request: Request| {
        if request.method != method {
            return (200, b"event: x\ndata: y\n\n".into());
        }
        let body = request.json();
        let status = if knows(&body) { 204 } else { 400 };
        seen.borrow_mut().push(body);
        (status, Vec::new())
    })
    .await;
    (open(&address), bodies)
}

#[test]
fn says_how_the_device_is_used_as_far_as_the_server_knows_that() {
    run(async {
        let knows: Rc<RefCell<Vec<&str>>> = Rc::default();
        let known = knows.clone();
        let (server, bodies) = older("PUT", move |body| {
            let known = known.borrow();
            let mut keys = body.as_object().unwrap().keys();
            keys.all(|key| key == "name" || key == "kind" || known.contains(&key.as_str()))
        })
        .await;
        let told = || -> Vec<Value> {
            let without = |mut body: Value| {
                let body_of = body.as_object_mut().unwrap();
                assert_eq!(body_of.remove("name"), Some(json!("Desk")));
                assert_eq!(body_of.remove("kind"), Some(json!("computer")));
                body
            };
            bodies.take().into_iter().map(without).collect()
        };
        let state = Rc::new(RefCell::new(OutputState {
            mode: OutputMode::Exclusive,
            can_switch: true,
            problem: None,
        }));
        let now = state.clone();
        let desk = output("Desk", "hw", false, None);
        let device = server.output(&desk, move || now.borrow().clone());
        device.register().await.unwrap();
        device.register().await.unwrap();
        let exclusive = json!({ "mode": "exclusive", "canSwitch": true });
        assert_eq!(
            told(),
            [json!({ "output": exclusive }), json!({}), json!({})]
        );

        // the server was updated, which closed the connection
        state.borrow_mut().mode = OutputMode::Shared;
        let shared = json!({ "mode": "shared", "canSwitch": true });
        *knows.borrow_mut() = vec!["sound"];
        let events = listen(&device).await;
        assert_eq!(events[0].event, "open");
        assert_eq!(events[1].data, "y");
        device.register().await.unwrap();
        assert_eq!(
            told(),
            [
                json!({ "sound": true, "output": shared }),
                json!({ "sound": true })
            ]
        );
        *knows.borrow_mut() = vec!["sound", "output"];
        listen(&device).await;
        device.register().await.unwrap();
        assert_eq!(told(), [json!({ "sound": true, "output": shared })]);
        *state.borrow_mut() = OutputState {
            mode: OutputMode::Exclusive,
            can_switch: true,
            problem: some("In use."),
        };
        device.register().await.unwrap();
        let problem = json!({ "mode": "exclusive", "canSwitch": true, "problem": "In use." });
        assert_eq!(told(), [json!({ "output": problem })], "without the sound");
    });
}

#[test]
fn says_how_far_the_track_has_loaded_as_far_as_the_server_knows_that() {
    run(async {
        let knows = Rc::new(Cell::new(false));
        let known = knows.clone();
        let (server, bodies) = older("POST", move |body| {
            known.get() || body["state"].get("bufferedMs").is_none()
        })
        .await;
        let device = server.output(&output("Desk", "hw", false, None), || unreachable!());
        let report = Report {
            request_id: some("r1"),
            error: None,
            state: PlaybackState {
                buffered_ms: Some(5000),
                ..PlaybackState::only(Transport::Playing)
            },
        };
        let older = json!({ "requestId": "r1", "state": { "transport": "playing" } });
        let newer =
            json!({ "requestId": "r1", "state": { "transport": "playing", "bufferedMs": 5000 } });
        device.report(report.clone()).await.unwrap();
        device.report(report.clone()).await.unwrap();
        assert_eq!(bodies.take(), [newer.clone(), older.clone(), older]);

        // the server was updated, which closed the connection
        knows.set(true);
        listen(&device).await;
        device.report(report).await.unwrap();
        assert_eq!(bodies.take(), [newer]);
    });
}

#[test]
fn has_pipewire_let_go_of_a_device_that_nothing_plays_on() {
    run(async {
        let calls = async |device: &str, states: &[&str]| {
            let asked = RefCell::new(Vec::new());
            let left = RefCell::new(states.to_vec());
            free_device_with(device, |args| {
                let mut left = left.borrow_mut();
                let state = if args[0] == "suspend-sink" {
                    asked.borrow_mut().push(args.join(" "));
                    ""
                } else if left.len() > 1 {
                    left.remove(0)
                } else {
                    left[0]
                };
                let sinks = json!([
                    { "name": "other", "state": "IDLE" },
                    { "name": "dac", "state": state },
                ]);
                async move { Ok(sinks.to_string()) }
            })
            .await;
            asked.into_inner()
        };
        let none: [&str; 0] = [];
        // the stream of the player itself is just gone
        assert_eq!(
            calls("pipewire/dac", &["RUNNING", "IDLE"]).await,
            ["suspend-sink dac 1"]
        );
        assert_eq!(calls("pipewire/dac", &["SUSPENDED"]).await, none);
        // another program plays on it
        assert_eq!(calls("pipewire/dac", &["RUNNING"]).await, none);
        // it would stay suspended there
        assert_eq!(calls("pulse/dac", &["IDLE"]).await, none);
        free_device_with("pipewire/dac", |_| async { Err(Error::new("no pactl")) }).await;
    });
}

#[test]
fn the_window_lists_the_chosen_devices_first_and_keeps_what_they_had() {
    let dacs = [
        dac("DX5 II, USB Audio", Some("hw"), Some("mix")),
        dac("Speakers", None, Some("speakers")),
    ];
    let outputs = [
        output("Study", "hw", false, Some("mix")),
        output("Attic", "gone", true, None),
    ];
    let mut devices = choices(&outputs, &dacs, "computer");
    let seen: Vec<_> = devices
        .iter()
        .map(|device| (device.name.as_str(), device.chosen, device.here))
        .collect();
    assert_eq!(
        seen,
        [
            ("Study", true, true),
            ("Attic", true, false),
            ("Speakers", false, true)
        ]
    );
    // the first one gets the name of the computer
    assert_eq!(choices(&[], &dacs, "computer")[0].name, "computer");

    devices[0].name = " Desk ".into();
    devices[1].chosen = false;
    devices[2].chosen = true;
    let after = chosen(&outputs, &dacs, &devices).unwrap();
    let desk = Output {
        name: "Desk".into(),
        ..outputs[0].clone()
    };
    assert_eq!(after[0], desk);
    assert_eq!(
        (after[1].name.as_str(), after[1].shared),
        ("Speakers", true)
    );
    assert_eq!(after.len(), 2);

    devices[2].name = "Desk".into();
    assert!(chosen(&outputs, &dacs, &devices).is_err(), "twice");
    devices[2].name = " ".into();
    assert!(chosen(&outputs, &dacs, &devices).is_err(), "no name");
    devices[2].name = "Speakers".into();
    assert!(chosen(&outputs, &dacs[..1], &devices).is_err(), "gone");
}

#[test]
fn the_choices_of_the_window_stay_in_the_settings() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("config.json");
    let edit = |config: &mut Config| {
        config.window.get_or_insert_default().background = Some(true);
    };
    change(&file, edit).unwrap();
    assert!(read_config(&file).unwrap().is_none(), "nobody signed in");
    write_config(&Config::default(), &file).unwrap();
    change(&file, edit).unwrap();
    save_tokens(&account("new", "token"), &file).unwrap();
    let window = read_config(&file).unwrap().unwrap().window.unwrap();
    assert_eq!((window.background, window.tray), (Some(true), None));
}
