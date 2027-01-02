use std::collections::HashMap;
use std::ffi::OsStr;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use reqwest::Response;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::time::{sleep, timeout};
use tokio_util::sync::CancellationToken;

use crate::error::{Error, Result};
use crate::http::{client, within};
use crate::system::command;

const ANSWER: Duration = Duration::from_secs(30);
const DOWNLOAD: Duration = Duration::from_secs(30 * 60);
const TRY: Duration = Duration::from_secs(30);
/// What an update leaves next to the program while it is busy.
const WORK: &str = ".update-";
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

/// Where the releases are. Another address is for the tests.
pub fn releases() -> String {
    std::env::var("JSMUSICDB_PLAYER_RELEASES").unwrap_or_else(|_| {
        "https://github.com/lucienimmink/jsmusicdb-plugins/releases/download".into()
    })
}

/// What the newest release has for this system. Each system has a file of its
/// own: none waits for the downloads of another.
pub fn newest() -> String {
    format!("player-{}.json", std::env::consts::OS)
}

/// Where people get the newest version.
pub const DOWNLOADS: &str = "https://github.com/lucienimmink/jsmusicdb-plugins/releases/tag/player";

/// What is in that file.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Release {
    pub version: String,
    /// The SHA-256 of each download, by its name.
    pub files: HashMap<String, String>,
}

/// The folder in the download for this system, as scripts/build.mjs names it.
pub fn package_name() -> String {
    let arch = match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => other,
    };
    format!("jsmusicdb-player-{}-{arch}", std::env::consts::OS)
}

fn packed() -> String {
    let kind = if cfg!(windows) { "zip" } else { "tar.gz" };
    format!("{}.{kind}", package_name())
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn numbers(version: &str) -> Option<[u64; 3]> {
    let mut parts = version.split('.').map(|part| {
        let digits = !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit());
        digits.then(|| part.parse().ok()).flatten()
    });
    let numbers = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(numbers)
}

pub fn parse_release(json: &[u8]) -> Result<Release> {
    serde_json::from_slice::<Release>(json)
        .ok()
        .filter(|release| numbers(&release.version).is_some())
        .ok_or_else(|| Error::new("The newest version could not be read."))
}

/// Whether version `a` comes after `b`.
pub fn is_newer(a: &str, b: &str) -> bool {
    numbers(a) > numbers(b)
}

async fn get(url: &str) -> Result<Response> {
    let response = client()?.get(url).send().await?;
    if response.status().is_success() {
        return Ok(response);
    }
    Err(Error::new(format!(
        "{url} answers {}.",
        response.status().as_u16()
    )))
}

/// The newest version, when it is newer than this one and there for this system.
pub async fn find_update(current: &str, releases: &str) -> Result<Option<Release>> {
    let release = within(ANSWER, async {
        let response = get(&format!("{releases}/player/{}", newest())).await?;
        parse_release(&response.bytes().await?)
    })
    .await?;
    let newer = is_newer(&release.version, current) && release.files.contains_key(&packed());
    Ok(newer.then_some(release))
}

/// Puts the files of a release in the place of those in `folder`. The program
/// that runs now goes on as it is, until it starts again. When nobody waits for
/// it any more it stops, and leaves everything as it was.
pub async fn install(
    release: &Release,
    folder: &Path,
    program: &OsStr,
    releases: &str,
) -> Result<()> {
    let version = &release.version;
    // next to the program: only within one disk a file moves in one go. It goes
    // when this is done; Windows keeps the program that runs: that one goes
    // with the next start
    let work = tempfile::Builder::new().prefix(WORK).tempdir_in(folder)?;
    let work = work.path();
    let name = packed();
    let file = work.join(&name);
    // from the release of that version, whose files never change
    let hash = within(DOWNLOAD, async {
        let mut response = get(&format!("{releases}/player@{version}/{name}")).await?;
        let mut to = fs::File::create(&file)?;
        let mut hash = Sha256::new();
        while let Some(piece) = response.chunk().await? {
            hash.update(&piece);
            to.write_all(&piece)?;
        }
        Ok(hex(&hash.finalize()))
    })
    .await?;
    if release.files.get(&name) != Some(&hash) {
        return Err(Error::new("The download is damaged."));
    }
    let unpacked = command(tar())
        .arg("-xf")
        .arg(&file)
        .arg("-C")
        .arg(work)
        .output()
        .await?;
    if !unpacked.status.success() {
        return Err(Error::new(format!(
            "The download could not be unpacked. {}",
            String::from_utf8_lossy(&unpacked.stderr).trim()
        )));
    }
    let fresh = work.join(package_name());
    let tried = timeout(TRY, command(fresh.join(program)).arg("--version").output())
        .await
        .map_err(|_| Error::new("The download does not start."))?
        .map_err(|error| Error::new(format!("The download does not start: {error}.")))?;
    let says = String::from_utf8_lossy(&tried.stdout);
    if !tried.status.success() {
        return Err(Error::new(format!(
            "The download does not start. {}",
            String::from_utf8_lossy(&tried.stderr).trim()
        )));
    }
    if says.trim() != version {
        return Err(Error::new(format!(
            "The download is version {}.",
            says.trim()
        )));
    }
    replace_files(&fresh, folder, &work.join("old"), Path::new(program))
}

/// Windows' own tar knows zip; another can come first in the PATH.
fn tar() -> PathBuf {
    if !cfg!(windows) {
        return "tar".into();
    }
    let root = std::env::var_os("SystemRoot").unwrap_or_else(|| r"C:\Windows".into());
    Path::new(&root).join("System32").join("tar.exe")
}

/// The files in a folder and in those in it, as they are named from there.
fn files_in(folder: &Path, at: &Path, files: &mut Vec<PathBuf>) -> std::io::Result<()> {
    for entry in fs::read_dir(folder.join(at))? {
        let entry = entry?;
        let name = at.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_dir() {
            files_in(folder, &name, files)?;
        } else if kind.is_file() {
            files.push(name);
        }
    }
    Ok(())
}

/// Moves every file in `from` to the same place in `to`, and what was there to
/// `old`. All of them, or none: when one fails, the old ones come back.
pub fn replace_files(from: &Path, to: &Path, old: &Path, last: &Path) -> Result<()> {
    let mut files = Vec::new();
    files_in(from, Path::new(""), &mut files)?;
    // the program itself last: until then the old one starts
    files.sort_by_key(|file| file == last);
    let mut undo: Vec<(PathBuf, Option<PathBuf>)> = Vec::new();
    let mut replace = |file: &Path| -> std::io::Result<()> {
        let (target, backup) = (to.join(file), old.join(file));
        for path in [&target, &backup] {
            fs::create_dir_all(path.parent().unwrap_or(path))?;
        }
        if target.exists() {
            // Windows lets a program that runs move, but not be replaced. Elsewhere
            // the file is never gone, not for a moment.
            if cfg!(windows) || fs::hard_link(&target, &backup).is_err() {
                fs::rename(&target, &backup)?;
            }
            undo.push((target.clone(), Some(backup)));
        } else {
            undo.push((target.clone(), None));
        }
        fs::rename(from.join(file), target)
    };
    let done = files.iter().try_for_each(|file| replace(file));
    if let Err(error) = done {
        for (target, backup) in undo.into_iter().rev() {
            let _ = match backup {
                Some(backup) => fs::rename(backup, target),
                None => fs::remove_file(target),
            };
        }
        return Err(error.into());
    }
    Ok(())
}

/// Removes what earlier updates left: the old program, or half a download.
pub async fn clean_up(folder: &Path) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    for entry in entries.flatten() {
        if !entry.file_name().to_string_lossy().starts_with(WORK) {
            continue;
        }
        let work = entry.path();
        // another player in this folder may be busy with one
        let age = entry
            .metadata()
            .and_then(|data| data.modified())
            .ok()
            .and_then(|at| SystemTime::now().duration_since(at).ok());
        if !work.join("old").exists() && age.is_none_or(|age| age < DAY) {
            continue;
        }
        // the old program may need a moment to stop
        for tries in 1..6 {
            if fs::remove_dir_all(&work).is_ok() || !work.exists() {
                break;
            }
            sleep(Duration::from_millis(200) * tries).await;
        }
    }
}

pub struct AutoUpdateOptions<U, B, L> {
    /// Installs what is newer, and says which version that is.
    pub update: U,
    /// Whether something plays, or is paused.
    pub busy: B,
    pub log: L,
    pub every: Duration,
    pub idle: Duration,
    pub look: Duration,
}

/// Keeps the program up to date. Resolves once a new version is in place and
/// nothing has played for a while: then it can start again. Or with false,
/// when it is to stop.
pub async fn auto_update<U, B, L>(
    stop: CancellationToken,
    options: AutoUpdateOptions<U, B, L>,
) -> bool
where
    U: AsyncFn() -> Result<Option<String>>,
    B: Fn() -> bool,
    L: Fn(&str),
{
    let AutoUpdateOptions {
        update,
        busy,
        log,
        every,
        idle,
        look,
    } = options;
    let work = async {
        let mut failed = String::new();
        loop {
            match update().await {
                Ok(Some(version)) => {
                    log(&format!(
                        "Version {version} is here: it starts once nothing plays."
                    ));
                    break;
                }
                Ok(None) => failed.clear(),
                Err(Error { message, .. }) => {
                    // without a network it would say so all day
                    if message != failed {
                        log(&format!(
                            "Unable to update: {message} It tries again later."
                        ));
                    }
                    failed = message;
                }
            }
            sleep(every).await;
        }
        let mut quiet = Duration::ZERO;
        loop {
            if busy() {
                quiet = Duration::ZERO;
            }
            if quiet >= idle {
                return true;
            }
            sleep(look).await;
            quiet += look;
        }
    };
    tokio::select! {
        biased;
        () = stop.cancelled() => false,
        ready = work => ready,
    }
}
