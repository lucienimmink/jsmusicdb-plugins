use std::path::Path;

use tokio::task::JoinHandle;

use crate::error::{Error, Result};

/// One player for each settings file: two with the same name in the app would
/// both do what it asks.
pub struct Lock {
    answering: JoinHandle<()>,
    #[cfg(unix)]
    socket: std::path::PathBuf,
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

fn runs_already() -> Error {
    Error::new("The player runs already on this computer.")
}

/// A socket and not a file with a process id: it is gone with the player.
#[cfg(unix)]
pub async fn lock(file: &Path) -> Result<Lock> {
    use tokio::net::{UnixListener, UnixStream};

    let mut socket = file.as_os_str().to_owned();
    socket.push(".lock");
    let socket = std::path::PathBuf::from(socket);
    if UnixStream::connect(&socket).await.is_ok() {
        return Err(runs_already());
    }
    if let Some(folder) = file.parent() {
        crate::config::create_private(folder)?;
    }
    let _ = std::fs::remove_file(&socket);
    let listener = UnixListener::bind(&socket)
        .map_err(|error| Error::new(format!("{}: {error}.", socket.display())))?;
    let answering = tokio::task::spawn_local(async move {
        loop {
            if listener.accept().await.is_err() {
                tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            }
        }
    });
    Ok(Lock { answering, socket })
}

/// A pipe, for the same reason.
#[cfg(windows)]
pub async fn lock(file: &Path) -> Result<Lock> {
    use sha2::{Digest, Sha256};
    use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};

    const PIPE_BUSY: i32 = 231;
    let hash = crate::update::hex(&Sha256::digest(file.to_string_lossy().as_bytes()));
    let address = format!(r"\\.\pipe\jsmusicdb-player-{}", &hash[..16]);
    match ClientOptions::new().open(&address) {
        Ok(_) => return Err(runs_already()),
        Err(error) if error.raw_os_error() == Some(PIPE_BUSY) => return Err(runs_already()),
        Err(_) => {}
    }
    let mut pipe = ServerOptions::new()
        .first_pipe_instance(true)
        .create(&address)?;
    let answering = tokio::task::spawn_local(async move {
        loop {
            let _ = pipe.connect().await;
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
