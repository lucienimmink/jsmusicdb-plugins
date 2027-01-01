mod common;

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::time::Duration;

use common::{FakeLibrary, FakeMpv, pause, run, track};
use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use futures_util::stream::{self, LocalBoxStream, StreamExt};
use jsmusicdb_player::error::{Error, Result};
use jsmusicdb_player::player::{Player, PlayerOptions};
use jsmusicdb_player::receiver::{Receiver, ReceiverOptions, ReceiverServer};
use jsmusicdb_player::sse::ServerEvent;
use jsmusicdb_player::types::{Command, ErrorCode, OutputMode, Report, Transport};
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

type Events = LocalBoxStream<'static, Result<ServerEvent>>;

struct FakeServer {
    events: Box<dyn Fn() -> Events>,
    reports: RefCell<Vec<Report>>,
    calls: RefCell<Vec<&'static str>>,
}

impl FakeServer {
    fn called(&self, what: &'static str) -> LocalBoxFuture<'static, Result<()>> {
        self.calls.borrow_mut().push(what);
        async { Ok(()) }.boxed_local()
    }

    fn last(&self) -> Report {
        self.reports.borrow().last().unwrap().clone()
    }

    fn count(&self) -> usize {
        self.reports.borrow().len()
    }
}

impl ReceiverServer for FakeServer {
    fn events(&self) -> Events {
        (self.events)()
    }
    fn register(&self) -> LocalBoxFuture<'static, Result<()>> {
        self.called("register")
    }
    fn unregister(&self) -> LocalBoxFuture<'static, Result<()>> {
        self.called("unregister")
    }
    fn report(&self, report: Report) -> LocalBoxFuture<'static, Result<()>> {
        self.reports.borrow_mut().push(report);
        async { Ok(()) }.boxed_local()
    }
}

struct Made {
    mpv: Rc<FakeMpv>,
    receiver: Rc<Receiver>,
    server: Rc<FakeServer>,
}

fn make_with(events: impl Fn() -> Events + 'static) -> Made {
    let mpv = FakeMpv::new();
    let server = Rc::new(FakeServer {
        events: Box::new(events),
        reports: RefCell::default(),
        calls: RefCell::default(),
    });
    let receiver = Receiver::new(ReceiverOptions {
        switch_to: {
            let server = server.clone();
            Box::new(move |mode| {
                server.called(match mode {
                    OutputMode::Shared => "shared",
                    OutputMode::Exclusive => "exclusive",
                })
            })
        },
        reconnect: Duration::from_millis(1),
        heartbeat: Duration::from_millis(3),
        ..ReceiverOptions::new(server.clone())
    });
    let changed = receiver.clone();
    receiver.attach(Player::new(PlayerOptions {
        changed: Box::new(move |state| changed.changed(state)),
        ..PlayerOptions::new(mpv.clone(), FakeLibrary::new([track("a"), track("b")]))
    }));
    Made {
        mpv,
        receiver,
        server,
    }
}

fn make() -> Made {
    make_with(|| stream::empty().boxed_local())
}

/// A command as the server sends it, with its type for an id.
fn command(kind: &str, more: Value) -> Value {
    let mut command = json!({ "requestId": kind, "type": kind });
    let more = more.as_object().unwrap().clone();
    command.as_object_mut().unwrap().extend(more);
    command
}

impl Made {
    async fn handle(&self, kind: &str, more: Value) {
        let command: Command = serde_json::from_value(command(kind, more)).unwrap();
        self.receiver.handle(command).await.unwrap();
    }

    async fn load(&self) {
        self.handle("load", json!({ "trackId": "a" })).await;
    }
}

#[test]
fn answers_each_command_and_reports_while_it_is_played_on() {
    run(async {
        let made = make();
        let Made { mpv, server, .. } = &made;
        made.load().await;
        assert_eq!(server.last().request_id.as_deref(), Some("load"));
        assert_eq!(server.last().state.transport, Transport::Playing);
        let count = server.count();
        mpv.at(1.0);
        mpv.at(2.0);
        assert_eq!(server.count(), count, "not for every moment");
        made.handle("pause", json!({})).await;
        assert_eq!(server.last().state.transport, Transport::Paused);
        made.handle("stop", json!({})).await;
        assert_eq!(
            serde_json::to_value(server.last()).unwrap(),
            json!({ "requestId": "stop", "state": { "transport": "stopped" } })
        );
    });
}

#[test]
fn says_what_went_wrong_and_that_nothing_plays_here_after_a_restart() {
    run(async {
        let made = make();
        let code = || made.server.last().error.map(|error| error.code);
        made.handle("play", json!({})).await;
        assert_eq!(code(), Some(ErrorCode::TakenOver));
        made.handle("load", json!({ "trackId": "x" })).await;
        assert_eq!(code(), Some(ErrorCode::MediaNotFound));
    });
}

#[test]
fn answers_a_command_that_it_does_not_know() {
    run(async {
        let made = make();
        made.load().await;
        made.handle("dance", json!({})).await;
        assert_eq!(made.server.last().request_id.as_deref(), Some("dance"));
        assert_eq!(made.server.last().error, None);
    });
}

#[test]
fn registers_on_every_connection_stays_registered_and_leaves_the_list() {
    run(async {
        let stop = CancellationToken::new();
        let connections = Rc::new(Cell::new(0));
        let event = |event: &str, data: String| {
            let event = event.to_owned();
            Ok(ServerEvent { event, data })
        };
        let events = {
            let (stop, connections) = (stop.clone(), connections.clone());
            move || {
                connections.set(connections.get() + 1);
                let open = stream::iter([event("open", String::new())]);
                if connections.get() == 1 {
                    return open.boxed_local();
                }
                let load = json!({ "data": command("load", json!({ "trackId": "a" })) });
                let load = stream::iter([event("playback.command", load.to_string())]);
                let stop = stop.clone();
                let end = stream::once(async move {
                    // the clock of Windows goes in steps of 16 ms
                    pause(200).await;
                    stop.cancel();
                })
                .filter_map(|()| async { None });
                open.chain(load).chain(end).boxed_local()
            }
        };
        let made = make_with(events);
        made.receiver.run(stop).await.unwrap();
        assert_eq!(connections.get(), 2);
        let calls = made.server.calls.borrow();
        assert!(calls.iter().filter(|&&call| call == "register").count() > 3);
        assert_eq!(calls.last(), Some(&"unregister"));
        assert_eq!(made.server.last().request_id.as_deref(), Some("load"));
    });
}

#[test]
fn stops_when_the_server_signs_it_out() {
    run(async {
        let made = make_with(|| stream::iter([Err(Error::signed_out())]).boxed_local());
        let end = made.receiver.run(CancellationToken::new()).await;
        assert_eq!(end, Err(Error::signed_out()));
    });
}

#[test]
fn passes_the_sound_on_and_one_for_music_that_is_gone_is_no_problem() {
    run(async {
        let made = make();
        let sound = json!({ "replayGain": false });
        made.handle("sound", json!({ "sound": sound })).await;
        assert_eq!(made.server.last().error, None);
        made.handle("load", json!({ "trackId": "a", "sound": sound }))
            .await;
        made.handle("sound", json!({ "sound": { "replayGain": true } }))
            .await;
        assert_eq!(made.server.last().request_id.as_deref(), Some("sound"));
        assert_eq!(made.server.last().error, None);
    });
}

#[test]
fn reports_how_far_the_track_has_loaded_at_once_when_that_is_all_of_it() {
    run(async {
        let made = make();
        let Made { mpv, server, .. } = &made;
        made.load().await;
        let count = server.count();
        mpv.cached_to(Some(50.0));
        assert_eq!(server.count(), count, "not for every moment");
        mpv.cached_to(Some(199.9));
        assert_eq!(server.count(), count + 1);
        assert_eq!(server.last().state.buffered_ms, Some(200_000));
        mpv.at(1.0);
        assert_eq!(server.count(), count + 1);
    });
}

#[test]
fn refuses_a_sound_that_is_out_of_range_and_changes_nothing() {
    run(async {
        let made = make();
        made.load().await;
        let eq = |preamp: i32, more: Value| {
            let mut band = json!({ "type": "peak", "frequency": 100, "q": 1, "gain": 3 });
            let more = more.as_object().unwrap().clone();
            band.as_object_mut().unwrap().extend(more);
            json!({ "replayGain": true, "equalizer": { "preamp": preamp, "bands": [band] } })
        };
        for wrong in [
            json!({ "replayGain": true, "balance": 2 }),
            eq(20, json!({})),
            eq(0, json!({ "gain": 300 })),
            eq(0, json!({ "frequency": "1],x" })),
            eq(0, json!({ "type": "volume" })),
        ] {
            made.handle("sound", json!({ "sound": wrong })).await;
            assert!(made.server.last().error.is_some(), "{wrong}");
            assert_eq!(made.server.last().state.transport, Transport::Playing);
        }
        let mut right = eq(0, json!({}));
        right["balance"] = json!(0.5);
        made.handle("sound", json!({ "sound": right })).await;
        assert_eq!(made.server.last().error, None);
    });
}

#[test]
fn switches_the_device_also_while_nothing_plays() {
    run(async {
        let made = make();
        made.handle("output", json!({ "mode": "shared" })).await;
        assert_eq!(*made.server.calls.borrow(), ["shared"]);
        assert_eq!(made.server.count(), 1);
        assert_eq!(
            serde_json::to_value(made.server.last()).unwrap(),
            json!({ "requestId": "output", "state": { "transport": "stopped" } })
        );
    });
}
