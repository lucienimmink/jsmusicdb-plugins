use std::cell::RefCell;
use std::rc::Rc;

use futures_util::FutureExt;
use futures_util::future::LocalBoxFuture;

use crate::collection::{Track, Tracks};
use crate::error::Result;
use crate::player::Library;
use crate::tasks::{Together, together};

pub trait LibrarySource {
    fn collection(&self) -> LocalBoxFuture<'static, Result<Tracks>>;
    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>>;
}

type Loading = Together<Result<Rc<Tracks>>>;

/// The server's collection, read once, and again after a scan.
pub struct ServerLibrary {
    server: Rc<dyn LibrarySource>,
    tracks: Rc<RefCell<Option<Loading>>>,
}

impl ServerLibrary {
    pub fn new(server: Rc<dyn LibrarySource>) -> Self {
        Self {
            server,
            tracks: Rc::default(),
        }
    }

    /// Begins at once; waiting for it is only for who wants to know.
    pub fn refresh(&self) -> Together<Result<Rc<Tracks>>> {
        let collection = self.server.collection();
        let loading = together(collection.map(|tracks| tracks.map(Rc::new)));
        *self.tracks.borrow_mut() = Some(loading.clone());
        let (tracks, mine) = (self.tracks.clone(), loading.clone());
        tokio::task::spawn_local(async move {
            if mine.clone().await.is_err() {
                // the next one that needs a track tries again
                tracks.borrow_mut().take_if(|now| now.ptr_eq(&mine));
            }
        });
        loading
    }

    async fn find(self: Rc<Self>, id: String) -> Result<Option<Rc<Track>>> {
        let known = self.tracks.borrow().clone();
        let fresh = known.is_none();
        let tracks = known.unwrap_or_else(|| self.refresh()).await?;
        if let Some(track) = tracks.get(&id) {
            return Ok(Some(track.clone()));
        }
        if fresh {
            return Ok(None);
        }
        // new since the collection was read
        Ok(self.refresh().await?.get(&id).cloned())
    }
}

/// The player has it as an `Rc`, which its answers hold on to.
impl Library for Rc<ServerLibrary> {
    fn track(&self, id: &str) -> LocalBoxFuture<'static, Result<Option<Rc<Track>>>> {
        self.clone().find(id.to_owned()).boxed_local()
    }

    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>> {
        self.server.media_url(path)
    }
}
