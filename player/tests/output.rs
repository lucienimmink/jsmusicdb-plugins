mod common;

use std::cell::{OnceCell, RefCell};
use std::rc::Rc;
use std::time::Duration;

use common::{run, settle};
use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;
use jsmusicdb_player::config::Output;
use jsmusicdb_player::output::{OutputSwitch, OutputSwitchOptions};
use jsmusicdb_player::types::{OutputMode, OutputState};
use tokio::sync::oneshot;

fn dac() -> Output {
    Output {
        name: "DAC".into(),
        device: "hw".into(),
        shared: false,
        other: Some("mix".into()),
        client_id: "1".into(),
    }
}

fn state(mode: OutputMode, problem: Option<&str>) -> OutputState {
    OutputState {
        mode,
        can_switch: true,
        problem: problem.map(str::to_owned),
    }
}

type List<T> = Rc<RefCell<Vec<T>>>;

fn make(
    switch_to: impl Fn() -> LocalBoxFuture<'static, Option<String>> + 'static,
    output: Output,
    answer_ms: u64,
) -> (Rc<OutputSwitch>, List<OutputState>, List<Output>) {
    let (told, saved) = (List::default(), List::default());
    let made: Rc<OnceCell<Rc<OutputSwitch>>> = Rc::default();
    let device = OutputSwitch::new(OutputSwitchOptions {
        output,
        switch_to: Box::new(move |_, _| switch_to()),
        register: {
            let (told, made) = (told.clone(), made.clone());
            Box::new(move || {
                told.borrow_mut().push(made.get().unwrap().state());
                async { Ok(()) }.boxed_local()
            })
        },
        save: {
            let saved = saved.clone();
            Box::new(move |output: &Output| {
                saved.borrow_mut().push(output.clone());
                Ok(())
            })
        },
        log: Box::new(|_| {}),
        answer: Duration::from_millis(answer_ms),
    });
    let _ = made.set(device.clone());
    (device, told, saved)
}

fn opens() -> LocalBoxFuture<'static, Option<String>> {
    async { None }.boxed_local()
}

#[test]
fn shares_the_device_tells_the_app_and_remembers_it() {
    run(async {
        let (device, told, saved) = make(opens, dac(), 1000);
        assert_eq!(device.state(), state(OutputMode::Exclusive, None));
        device.clone().to(OutputMode::Exclusive).await.unwrap();
        assert!(told.borrow().is_empty());
        device.clone().to(OutputMode::Shared).await.unwrap();
        assert_eq!(*told.borrow(), [state(OutputMode::Shared, None)]);
        let switched = Output {
            device: "mix".into(),
            other: Some("hw".into()),
            shared: true,
            ..dac()
        };
        assert_eq!(*saved.borrow(), [switched]);
        device.to(OutputMode::Exclusive).await.unwrap();
        assert_eq!(saved.borrow()[1], dac());
    });
}

#[test]
fn goes_back_and_says_why_when_the_device_does_not_open() {
    run(async {
        let (open, opened) = oneshot::channel::<String>();
        let opened = RefCell::new(Some(opened));
        let switch_to = move || {
            let opened = opened.borrow_mut().take().unwrap();
            async { opened.await.ok() }.boxed_local()
        };
        let (device, told, saved) = make(switch_to, dac(), 5);
        // in time for the server, though it still tries
        device.clone().to(OutputMode::Shared).await.unwrap();
        assert_eq!(device.state().mode, OutputMode::Shared);
        open.send("In use.".into()).unwrap();
        settle().await;
        assert_eq!(
            told.borrow().last(),
            Some(&state(OutputMode::Exclusive, Some("In use.")))
        );
        assert_eq!(*saved.borrow(), [dac()]);
    });
}

#[test]
fn a_device_that_can_only_be_shared_stays_so() {
    run(async {
        let output = Output {
            device: "auto".into(),
            shared: true,
            other: None,
            ..dac()
        };
        let (device, ..) = make(opens, output, 1000);
        let only = serde_json::to_value(device.state()).unwrap();
        assert_eq!(only, serde_json::json!({ "mode": "shared" }));
        let error = device.to(OutputMode::Exclusive).await.unwrap_err();
        assert!(error.message.contains("one way"), "{error}");
    });
}
