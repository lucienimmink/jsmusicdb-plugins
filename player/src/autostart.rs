use std::collections::BTreeMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use crate::error::{Error, Result};
use crate::system::{command, program};

const NAME: &str = "JSMusicDB player";

pub type Environment = BTreeMap<String, String>;

/// Where mpv is, and which settings: a service does not have them by itself.
fn environment() -> Environment {
    let set = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
    let config = set("JSMUSICDB_PLAYER_CONFIG")
        .map(|_| crate::config::config_path().to_string_lossy().into_owned());
    [("PATH", set("PATH")), ("JSMUSICDB_PLAYER_CONFIG", config)]
        .into_iter()
        .filter_map(|(name, value)| Some((name.into(), value?)))
        .collect()
}

fn in_home(parts: &[&str]) -> PathBuf {
    let home = std::env::home_dir().unwrap_or_default();
    parts.iter().fold(home, |path, part| path.join(part))
}

// Linux: a service of systemd, for this user

const SERVICE: &str = "jsmusicdb-player.service";

fn service_path() -> PathBuf {
    in_home(&[".config", "systemd", "user", SERVICE])
}

fn quoted(text: &str) -> String {
    let text = text
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('%', "%%");
    format!("\"{text}\"")
}

pub fn systemd_unit(program: &str, env: &Environment) -> String {
    let command = quoted(program).replace('$', "$$");
    let env: String = env
        .iter()
        .map(|(name, value)| format!("Environment={}\n", quoted(&format!("{name}={value}"))))
        .collect();
    format!(
        "[Unit]
Description={NAME}
After=network-online.target

[Service]
ExecStart={command}
{env}Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
"
    )
}

/// The icon next to the player in the mixer, which looks for it by the name that
/// mpv has there.
const ICON: &[u8] = include_bytes!("../assets/icon.png");

fn icons_path() -> PathBuf {
    std::env::var_os("XDG_DATA_HOME")
        .filter(|folder| !folder.is_empty())
        .map_or_else(|| in_home(&[".local", "share"]), PathBuf::from)
        .join("icons")
}

fn icon_in(icons: &Path) -> PathBuf {
    icons.join("hicolor/192x192/apps/JSMusicDB.png")
}

/// A desktop may have a list of the icons: it reads them again when the folder
/// is newer.
fn icons_changed(icons: &Path) -> std::io::Result<()> {
    std::fs::File::open(icons.join("hicolor"))?.set_modified(std::time::SystemTime::now())
}

pub fn add_icon(icons: &Path) -> Result<()> {
    save(&icon_in(icons), ICON)?;
    Ok(icons_changed(icons)?)
}

pub fn remove_icon(icons: &Path) -> Result<()> {
    std::fs::remove_file(icon_in(icons))?;
    Ok(icons_changed(icons)?)
}

// macOS: an agent of launchd

const LABEL: &str = "com.jsmusicdb.player";

fn agent_path() -> PathBuf {
    in_home(&["Library", "LaunchAgents", &format!("{LABEL}.plist")])
}

fn log_path() -> PathBuf {
    in_home(&["Library", "Logs", "jsmusicdb-player.log"])
}

fn xml(text: &str) -> String {
    let text = text.replace('&', "&amp;").replace('<', "&lt;");
    format!("<string>{text}</string>")
}

pub fn launch_agent(program: &str, env: &Environment, log: &str) -> String {
    let env: Vec<String> = env
        .iter()
        .map(|(name, value)| format!("<key>{name}</key>\n    {}", xml(value)))
        .collect();
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  {label}
  <key>ProgramArguments</key>
  <array>
    {program}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    {env}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>StandardOutPath</key>
  {log}
  <key>StandardErrorPath</key>
  {log}
</dict>
</plist>
"#,
        label = xml(LABEL),
        program = xml(program),
        env = env.join("\n    "),
        log = xml(log),
    )
}

// Windows: with the programs that start when the user signs in, which needs no
// administrator, and shows in Task Manager › Startup apps

const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

/// In a window of its own, out of the way.
pub fn windows_command(program: &str) -> String {
    format!("cmd /c start \"{NAME}\" /min \"{program}\"")
}

/// Starts the player in a window that stays when this one is gone.
#[cfg(windows)]
fn start_window(line: &str) -> Result<()> {
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;

    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    std::process::Command::new("cmd")
        .raw_arg(line.strip_prefix("cmd ").unwrap_or(line))
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    Ok(())
}

#[cfg(not(windows))]
fn start_window(_line: &str) -> Result<()> {
    unreachable!("only Windows has these")
}

/// Starts the program anew, in the place of this one. Returns only when that
/// fails.
pub fn restart() -> Error {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // the same process: a terminal and systemd see it go on
        std::process::Command::new(program()).exec().into()
    }
    #[cfg(not(unix))]
    match start_window(&windows_command(&program().to_string_lossy())) {
        Ok(()) => std::process::exit(0),
        Err(error) => error,
    }
}

fn save(file: &Path, data: impl AsRef<[u8]>) -> Result<()> {
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)?;
    }
    Ok(std::fs::write(file, data)?)
}

async fn run(program: &str, args: &[&str]) -> Result<()> {
    let output = command(program)
        .args(args)
        .output()
        .await
        .map_err(|error| match error.kind() {
            ErrorKind::NotFound if program == "systemctl" => {
                Error::new("This needs systemd, which this system does not have.")
            }
            _ => Error::new(format!("{program}: {error}.")),
        })?;
    if output.status.success() {
        return Ok(());
    }
    let why = String::from_utf8_lossy(&output.stderr);
    Err(Error::new(format!(
        "{program} {} failed. {}",
        args.join(" "),
        why.trim()
    )))
}

async fn systemctl(args: &[&str]) -> Result<()> {
    run("systemctl", &[&["--user"], args].concat()).await
}

/// The domain of launchd for who is signed in.
async fn launchd_domain() -> Result<String> {
    let output = command("id").arg("-u").output().await?;
    let id = String::from_utf8_lossy(&output.stdout);
    Ok(format!("gui/{}", id.trim()))
}

/// Starts the player now, and each time the user signs in.
pub async fn autostart() -> Result<String> {
    let program = program().to_string_lossy();
    if cfg!(windows) {
        let line = windows_command(&program);
        #[rustfmt::skip]
        run("reg", &["add", RUN_KEY, "/v", NAME, "/t", "REG_SZ", "/d", &line, "/f"]).await?;
        start_window(&line)?;
        return Ok(
            "The player runs now, in a window of its own, and starts when you sign in to Windows."
                .into(),
        );
    }
    if cfg!(target_os = "macos") {
        let (agent, log) = (agent_path(), log_path());
        save(
            &agent,
            launch_agent(&program, &environment(), &log.to_string_lossy()),
        )?;
        let domain = launchd_domain().await?;
        let _ = run("launchctl", &["bootout", &format!("{domain}/{LABEL}")]).await;
        run(
            "launchctl",
            &["bootstrap", &domain, &agent.to_string_lossy()],
        )
        .await?;
        return Ok(format!(
            "The player runs now, and starts when you sign in. What it does is in {}",
            log.display()
        ));
    }
    save(&service_path(), systemd_unit(&program, &environment()))?;
    // it plays without one too
    let _ = add_icon(&icons_path());
    systemctl(&["daemon-reload"]).await?;
    systemctl(&["enable", SERVICE]).await?;
    systemctl(&["restart", SERVICE]).await?;
    Ok(
        "The player runs now, and starts when you sign in. To see what it does:
  journalctl --user -u jsmusicdb-player -f
To start it also when nobody signs in, as on a computer without a screen:
  loginctl enable-linger"
            .into(),
    )
}

pub async fn autostart_off() -> Result<String> {
    if cfg!(windows) {
        let _ = run("reg", &["delete", RUN_KEY, "/v", NAME, "/f"]).await;
        return Ok("The player no longer starts by itself. If it runs, close its window.".into());
    }
    if cfg!(target_os = "macos") {
        let agent = format!("{}/{LABEL}", launchd_domain().await?);
        let _ = run("launchctl", &["bootout", &agent]).await;
        let _ = std::fs::remove_file(agent_path());
    } else {
        let _ = systemctl(&["disable", "--now", SERVICE]).await;
        let _ = std::fs::remove_file(service_path());
        let _ = remove_icon(&icons_path());
        systemctl(&["daemon-reload"]).await?;
    }
    Ok("The player stopped, and no longer starts by itself.".into())
}
