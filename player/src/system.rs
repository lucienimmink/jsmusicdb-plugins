use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// Another version is for player/scripts/smoke.mjs, which tries an update.
pub const VERSION: &str = match option_env!("JSMUSICDB_PLAYER_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

/// Whether this is the program people download, as player/scripts/build.mjs
/// makes it. One from `cargo run` does not update itself.
pub const IS_PROGRAM: bool = option_env!("JSMUSICDB_PLAYER_PACKAGED").is_some();

/// This program. Asked for when it starts, and kept: after an update, the
/// system knows the old one by another name.
pub fn program() -> &'static Path {
    static PROGRAM: OnceLock<PathBuf> = OnceLock::new();
    PROGRAM.get_or_init(|| {
        let program = std::env::current_exe().unwrap_or_else(|_| "jsmusicdb-player".into());
        if cfg!(windows) {
            // its full path would begin with \\?\, which cmd does not know
            return program;
        }
        program.canonicalize().unwrap_or(program)
    })
}

/// The folder the program is in.
pub fn program_folder() -> &'static Path {
    program().parent().unwrap_or(Path::new("."))
}

/// The mpv that came with the program, as on Windows, or the system's own.
pub fn mpv_path() -> PathBuf {
    let own = program_folder().join("mpv").join("mpv.exe");
    if cfg!(windows) && IS_PROGRAM && own.exists() {
        own
    } else {
        "mpv".into()
    }
}

pub fn mpv_missing(system: &str) -> String {
    let how = match system {
        "windows" => "Keep the folder \"mpv\" next to the program, or install mpv.",
        "macos" => "Install it with Homebrew (https://brew.sh): brew install mpv",
        _ => "Install it with your system's packages, such as: sudo apt install mpv",
    };
    format!("The player needs mpv, which is not found. {how}")
}

/// A program that runs without a window of its own, and stops with this one.
pub fn command(program: impl AsRef<std::ffi::OsStr>) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(program);
    command.kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    command
}

/// Whether it was installed with a .deb or .rpm: the system keeps its files,
/// so it does not replace them itself.
pub fn from_package() -> bool {
    cfg!(target_os = "linux") && IS_PROGRAM && program().starts_with("/usr/bin")
}

/// Whether the desktop is a dark one, as it tells every program on Linux.
#[cfg(target_os = "linux")]
pub async fn prefers_dark() -> Option<bool> {
    let asking = async {
        let desktop = zbus::Connection::session().await.ok()?;
        let reply = desktop
            .call_method(
                Some("org.freedesktop.portal.Desktop"),
                "/org/freedesktop/portal/desktop",
                Some("org.freedesktop.portal.Settings"),
                "ReadOne",
                &("org.freedesktop.appearance", "color-scheme"),
            )
            .await
            .ok()?;
        let value: zbus::OwnedVariant = reply.body().deserialize().ok()?;
        // 0: no preference, 2: light
        u32::try_from(value).ok().map(|scheme| scheme == 1)
    };
    let limit = std::time::Duration::from_secs(1);
    tokio::time::timeout(limit, asking).await.ok().flatten()
}

#[cfg(not(target_os = "linux"))]
pub async fn prefers_dark() -> Option<bool> {
    None
}
