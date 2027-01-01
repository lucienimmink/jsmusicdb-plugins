use std::future::Future;
use std::task::{Context, Waker};

use futures_util::FutureExt;
use futures_util::future::{LocalBoxFuture, Shared};

/// Starts work on its own. What it does before it first has to wait is done
/// when this returns, so no event can come in between.
pub fn spawn_now(work: impl Future<Output = ()> + 'static) {
    let mut work = Box::pin(work);
    let mut context = Context::from_waker(Waker::noop());
    if work.as_mut().poll(&mut context).is_pending() {
        tokio::task::spawn_local(work);
    }
}

/// Work that goes on by itself, and that more than one can wait for.
pub type Together<T> = Shared<LocalBoxFuture<'static, T>>;

pub fn together<T: Clone + 'static>(work: impl Future<Output = T> + 'static) -> Together<T> {
    let work = work.boxed_local().shared();
    tokio::task::spawn_local(work.clone());
    work
}
