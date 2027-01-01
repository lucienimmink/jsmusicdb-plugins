use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

use futures_util::future::LocalBoxFuture;

use crate::config::Output;
use crate::error::{Error, Result};
use crate::mpv::Target;
use crate::types::{OutputMode, OutputState};

type Save = Box<dyn Fn(&Output) -> Result<()>>;

pub struct OutputSwitchOptions {
    pub output: Output,
    /// The player's: to the first, or back to the second, and why then.
    pub switch_to: Box<dyn Fn(Target, Target) -> LocalBoxFuture<'static, Option<String>>>,
    /// Tells the app how the device is used now.
    pub register: Box<dyn Fn() -> LocalBoxFuture<'static, Result<()>>>,
    pub save: Save,
    pub log: Box<dyn Fn(&str)>,
    pub answer: Duration,
}

/// The server waits 5 seconds for an answer.
pub const ANSWER: Duration = Duration::from_secs(4);

struct Now {
    output: Rc<Output>,
    problem: Option<String>,
}

/// One audio device: the player's alone, or shared with other programs.
pub struct OutputSwitch {
    options: OutputSwitchOptions,
    now: RefCell<Now>,
}

impl Output {
    pub fn target(&self) -> Target {
        Target {
            device: self.device.clone(),
            shared: self.shared,
        }
    }
}

impl OutputSwitch {
    pub fn new(options: OutputSwitchOptions) -> Rc<Self> {
        Rc::new(Self {
            now: RefCell::new(Now {
                output: Rc::new(options.output.clone()),
                problem: None,
            }),
            options,
        })
    }

    pub fn state(&self) -> OutputState {
        let Now { output, problem } = &*self.now.borrow();
        OutputState {
            mode: if output.shared {
                OutputMode::Shared
            } else {
                OutputMode::Exclusive
            },
            can_switch: output.other.is_some(),
            problem: problem.clone(),
        }
    }

    /// Resolves once it is so, or when that takes long: it goes on then.
    pub async fn to(self: Rc<Self>, mode: OutputMode) -> Result<()> {
        if mode == self.state().mode {
            return Ok(());
        }
        let before = self.now.borrow().output.clone();
        let next = before
            .switched()
            .map(Rc::new)
            .ok_or_else(|| Error::new("The device can only be used in one way."))?;
        *self.now.borrow_mut() = Now {
            output: next.clone(),
            problem: None,
        };
        (self.options.log)(match mode {
            OutputMode::Shared => "Shares the device.",
            OutputMode::Exclusive => "Has the device to itself.",
        });
        self.register().await;
        let answer = self.options.answer;
        let done = tokio::task::spawn_local(self.carry_out(next, before));
        let _ = tokio::time::timeout(answer, done).await;
        Ok(())
    }

    async fn carry_out(self: Rc<Self>, next: Rc<Output>, before: Rc<Output>) {
        let problem = (self.options.switch_to)(next.target(), before.target()).await;
        // switched again meanwhile
        if !Rc::ptr_eq(&self.now.borrow().output, &next) {
            return;
        }
        if let Some(problem) = problem {
            *self.now.borrow_mut() = Now {
                output: before,
                problem: Some(problem.chars().take(200).collect()),
            };
            self.register().await;
        }
        let output = self.now.borrow().output.clone();
        if let Err(error) = (self.options.save)(&output) {
            (self.options.log)(&error.message);
        }
    }

    /// When this fails, the next heartbeat tells it.
    async fn register(&self) {
        if let Err(error) = (self.options.register)().await {
            (self.options.log)(&error.message);
        }
    }
}
