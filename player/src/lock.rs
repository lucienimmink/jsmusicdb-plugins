use std::path::{Path, PathBuf};
use std::time::Duration;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};
use tokio::task::JoinHandle;
use tokio::time::timeout;

use crate::error::{Error, Result};

/// Said to a player: stop, as after Ctrl+C.
pub const STOP: &str = "stop";
/// Said to the one that keeps the window: show it.
pub const SHOW: &str = "show";

/// How long the one that connects may take to say something.
const SAY: Duration = Duration::from_secs(1);

/// One player for each settings file: two with the same name in the app would
/// both do what it asks.
pub struct Lock {
    answering: JoinHandle<()>,
    #[cfg(unix)]
    socket: PathBuf,
}

impl Lock {
    /// Lets another one start.
    pub async fn release(self) {
        self.answering.abort();
        let _ = self.answering.await;
        #[cfg(unix)]
        let _ = std::fs::remove_file(&self.socket);
    }
}

/// The lock of the window goes by another name: it and a player can both run.
pub fn window_lock(config: &Path) -> PathBuf {
    let mut file = config.as_os_str().to_owned();
    file.push(".window");
    file.into()
}

fn runs_already() -> Error {
    Error::new("The player runs already on this computer.")
}

pub async fn lock(file: &Path) -> Result<Lock> {
    lock_and_hear(file, |_| {}).await
}

/// What the other side says, or nothing when it only looks who is there.
async fn hear(mut from: impl AsyncRead + Unpin) -> String {
    let mut word = [0; 16];
    let read = timeout(SAY, from.read(&mut word)).await;
    let length = read.ok().and_then(std::result::Result::ok).unwrap_or(0);
    String::from_utf8_lossy(&word[..length]).into_owned()
}

#[cfg(unix)]
fn socket_of(file: &Path) -> PathBuf {
    let mut socket = file.as_os_str().to_owned();
    socket.push(".lock");
    socket.into()
}

/// Whether one runs with this lock; it gets to hear `word`.
#[cfg(unix)]
pub async fn say(file: &Path, word: &str) -> bool {
    let Ok(mut to) = tokio::net::UnixStream::connect(socket_of(file)).await else {
        return false;
    };
    to.write_all(word.as_bytes()).await.is_ok()
}

/// A socket and not a file with a process id: it is gone with the player.
/// `heard` gets what others say to it.
#[cfg(unix)]
pub async fn lock_and_hear(file: &Path, heard: impl Fn(&str) + 'static) -> Result<Lock> {
    use tokio::net::UnixListener;

    if say(file, "").await {
        return Err(runs_already());
    }
    let socket = socket_of(file);
    if let Some(folder) = file.parent() {
        crate::config::create_private(folder)?;
    }
    let _ = std::fs::remove_file(&socket);
    let listener = UnixListener::bind(&socket)
        .map_err(|error| Error::new(format!("{}: {error}.", socket.display())))?;
    let heard = std::rc::Rc::new(heard);
    let answering = tokio::task::spawn_local(async move {
        loop {
            match listener.accept().await {
                Ok((from, _)) => {
                    let heard = heard.clone();
                    tokio::task::spawn_local(async move { heard(&hear(from).await) });
                }
                Err(_) => tokio::time::sleep(Duration::from_secs(1)).await,
            }
        }
    });
    Ok(Lock { answering, socket })
}

#[cfg(windows)]
fn address_of(file: &Path) -> String {
    use sha2::{Digest, Sha256};

    let hash = crate::update::hex(&Sha256::digest(file.to_string_lossy().as_bytes()));
    format!(r"\\.\pipe\jsmusicdb-player-{}", &hash[..16])
}

#[cfg(windows)]
pub async fn say(file: &Path, word: &str) -> bool {
    use tokio::net::windows::named_pipe::ClientOptions;

    const PIPE_BUSY: i32 = 231;
    for _ in 0..20 {
        match ClientOptions::new().open(address_of(file)) {
            Ok(mut to) => return word.is_empty() || to.write_all(word.as_bytes()).await.is_ok(),
            // it listens to another one: it is there
            Err(error) if error.raw_os_error() == Some(PIPE_BUSY) => {
                if word.is_empty() {
                    return true;
                }
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
            Err(_) => return false,
        }
    }
    true
}

/// A pipe, for the same reason.
#[cfg(windows)]
pub async fn lock_and_hear(file: &Path, heard: impl Fn(&str) + 'static) -> Result<Lock> {
    use tokio::net::windows::named_pipe::ServerOptions;

    if say(file, "").await {
        return Err(runs_already());
    }
    let address = address_of(file);
    let mut pipe = ServerOptions::new()
        .first_pipe_instance(true)
        .create(&address)?;
    let answering = tokio::task::spawn_local(async move {
        loop {
            let _ = pipe.connect().await;
            heard(&hear(&mut pipe).await);
            // the next one is there before this one goes: the name stays taken
            match ServerOptions::new().create(&address) {
                Ok(next) => pipe = next,
                Err(_) => {
                    let _ = pipe.disconnect();
                }
            }
        }
    });
    Ok(Lock { answering })
}
