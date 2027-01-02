use std::collections::BTreeMap;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::error::{Error, Result};
use crate::lock::{STOP, say};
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

pub fn launch_agent(program: &str, args: &[&str], env: &Environment, log: &str) -> String {
    let env: Vec<String> = env
        .iter()
        .map(|(name, value)| format!("<key>{name}</key>\n    {}", xml(value)))
        .collect();
    let program: Vec<String> = [&[program], args].concat().into_iter().map(xml).collect();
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
        program = program.join("\n    "),
        env = env.join("\n    "),
        log = xml(log),
    )
}

// Windows: with the programs that start when the user signs in, which needs no
// administrator, and shows in Task Manager › Startup apps

const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

/// Minimised, which tells the program to close the console it gets: without one
/// of its own, it would be gone with the terminal that starts it.
pub fn windows_command(program: &str) -> String {
    format!("cmd /c start \"{NAME}\" /min \"{program}\"")
}

/// For the window, which hides the other one.
fn windows_window_command(program: &str) -> String {
    format!("{} {}", windows_command(program), WINDOW.join(" "))
}

/// Starts the player apart from this one, so that it stays when this is gone.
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
            "The player runs now, in the background, and starts when you sign in to Windows."
                .into(),
        );
    }
    if cfg!(target_os = "macos") {
        let (agent, log) = (agent_path(), log_path());
        save(
            &agent,
            launch_agent(&program, &[], &environment(), &log.to_string_lossy()),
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

/// Asks the player to stop, and waits until it did.
async fn stop_player() -> Result<()> {
    let file = crate::config::config_path();
    if !say(&file, STOP).await {
        return Ok(());
    }
    for _ in 0..50 {
        if !say(&file, "").await {
            return Ok(());
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Err(Error::new(
        "The player no longer starts by itself, but the one that runs now does not stop. End it in Task Manager.",
    ))
}

pub async fn autostart_off() -> Result<String> {
    if cfg!(windows) {
        let _ = run("reg", &["delete", RUN_KEY, "/v", NAME, "/f"]).await;
        // it has no window to close
        stop_player().await?;
        return Ok("The player stopped, and no longer starts by itself.".into());
    }
    if cfg!(target_os = "macos") {
        let agent = format!("{}/{LABEL}", launchd_domain().await?);
        let _ = run("launchctl", &["bootout", &agent]).await;
        let _ = std::fs::remove_file(agent_path());
    } else {
        let _ = systemctl(&["disable", "--now", SERVICE]).await;
        let _ = std::fs::remove_file(service_path());
        // the menu of the desktop may have it too
        if !menu_entry().exists() {
            let _ = remove_icon(&icons_path());
        }
        systemctl(&["daemon-reload"]).await?;
    }
    Ok("The player stopped, and no longer starts by itself.".into())
}

// The window, and what it asks for

/// How the window starts with the computer: only its icon in the tray.
pub const WINDOW: [&str; 2] = ["window", "--tray"];

/// What starts when the user signs in.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Starts {
    /// The player alone.
    Player,
    /// The window, which starts the player.
    Window,
}

fn folder_of(variable: &str, otherwise: &[&str]) -> PathBuf {
    std::env::var_os(variable)
        .filter(|folder| !folder.is_empty())
        .map_or_else(|| in_home(otherwise), PathBuf::from)
}

const ENTRY: &str = "jsmusicdb-player.desktop";

fn autostart_entry() -> PathBuf {
    folder_of("XDG_CONFIG_HOME", &[".config"])
        .join("autostart")
        .join(ENTRY)
}

fn menu_entry() -> PathBuf {
    folder_of("XDG_DATA_HOME", &[".local", "share"])
        .join("applications")
        .join(ENTRY)
}

/// An entry for the menu of a desktop, or for what starts with it.
pub fn desktop_entry(program: &str, args: &[&str], config: Option<&str>) -> String {
    // quoted twice: as an argument, and as a text in this file
    let argument = |text: &str| {
        let mut quoted = String::new();
        for letter in text.chars() {
            match letter {
                '"' | '`' | '$' => quoted.extend(['\\', '\\', letter]),
                '\\' => quoted.push_str(r"\\\\"),
                '%' => quoted.push_str("%%"),
                _ => quoted.push(letter),
            }
        }
        format!("\"{quoted}\"")
    };
    let settings = config
        .map(|file| {
            format!(
                "env {} ",
                argument(&format!("JSMUSICDB_PLAYER_CONFIG={file}"))
            )
        })
        .unwrap_or_default();
    format!(
        "[Desktop Entry]
Type=Application
Name={NAME}
Comment=Plays JSMusicDB on a DAC
Exec={settings}{} {}
Icon=JSMusicDB
Terminal=false
Categories=AudioVideo;Audio;
StartupWMClass=jsmusicdb-player
",
        argument(program),
        args.join(" ")
    )
}

fn save_entry(file: &Path, args: &[&str]) -> Result<()> {
    let env = environment();
    let config = env.get("JSMUSICDB_PLAYER_CONFIG").map(String::as_str);
    save(
        file,
        desktop_entry(&program().to_string_lossy(), args, config),
    )?;
    let _ = add_icon(&icons_path());
    Ok(())
}

/// A shortcut of Windows that opens the window.
#[cfg(windows)]
pub fn save_shortcut(file: &Path, program: &Path) -> Result<()> {
    use windows::Win32::System::Com::{
        CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx,
        CoUninitialize, IPersistFile,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};
    use windows::core::{HSTRING, Interface};

    let write = || -> windows::core::Result<()> {
        // SAFETY: this thread has COM by now, and each text outlives its call
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            link.SetPath(&HSTRING::from(program))?;
            link.SetArguments(&HSTRING::from(WINDOW[0]))?;
            link.SetDescription(&HSTRING::from("Plays JSMusicDB on a DAC"))?;
            if let Some(folder) = program.parent() {
                link.SetWorkingDirectory(&HSTRING::from(folder))?;
            }
            link.cast::<IPersistFile>()?
                .Save(&HSTRING::from(file), true)
        }
    };
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)?;
    }
    // a thread of its own: what others do with COM does not matter then
    let written = std::thread::scope(|scope| {
        scope
            .spawn(|| {
                // SAFETY: what it gives is gone before CoUninitialize
                unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.ok()?;
                let written = write();
                unsafe { CoUninitialize() };
                written
            })
            .join()
    });
    written
        .map_err(|_| Error::new("The shortcut was not made."))?
        .map_err(|error| Error::new(format!("{}: {error}", file.display())))
}

/// In the menu of the desktop on Linux, and the start menu of Windows. Written
/// again when the folder of the player moved.
pub fn add_to_menu() {
    #[cfg(windows)]
    if crate::system::IS_PROGRAM {
        let menu = folder_of("APPDATA", &["AppData", "Roaming"])
            .join(r"Microsoft\Windows\Start Menu\Programs");
        // it opens without one too
        let _ = save_shortcut(&menu.join(format!("{NAME}.lnk")), program());
    }
    // a package has its own
    if cfg!(target_os = "linux") && crate::system::IS_PROGRAM && !crate::system::from_package() {
        let _ = save_entry(&menu_entry(), &["window"]);
    }
}

async fn registered() -> Option<String> {
    let output = command("reg")
        .args(["query", RUN_KEY, "/v", NAME])
        .output()
        .await
        .ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

pub async fn starts() -> Option<Starts> {
    if cfg!(windows) {
        let line = registered().await?;
        return Some(if line.ends_with(&WINDOW.join(" ")) {
            Starts::Window
        } else {
            Starts::Player
        });
    }
    if cfg!(target_os = "macos") {
        let agent = std::fs::read_to_string(agent_path()).ok()?;
        return Some(if agent.contains(&xml(WINDOW[0])) {
            Starts::Window
        } else {
            Starts::Player
        });
    }
    if service_path().exists() {
        return Some(Starts::Player);
    }
    autostart_entry().exists().then_some(Starts::Window)
}

/// Whether the window starts when the user signs in. The player itself does
/// not start then: the window does that.
pub async fn autostart_window(on: bool) -> Result<()> {
    let program = program().to_string_lossy();
    if cfg!(windows) {
        let line = windows_window_command(&program);
        if on {
            #[rustfmt::skip]
            return run("reg", &["add", RUN_KEY, "/v", NAME, "/t", "REG_SZ", "/d", &line, "/f"]).await;
        }
        let _ = run("reg", &["delete", RUN_KEY, "/v", NAME, "/f"]).await;
    } else if cfg!(target_os = "macos") {
        if on {
            let log = log_path();
            let agent = launch_agent(&program, &WINDOW, &environment(), &log.to_string_lossy());
            return save(&agent_path(), agent);
        }
        let _ = std::fs::remove_file(agent_path());
    } else {
        if on {
            return save_entry(&autostart_entry(), &WINDOW);
        }
        let _ = std::fs::remove_file(autostart_entry());
    }
    Ok(())
}

/// Starts the player as a program of its own, that goes on when this one stops.
pub fn start_apart() -> Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        use std::process::Stdio;

        std::process::Command::new(program())
            .process_group(0)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        Ok(())
    }
    #[cfg(not(unix))]
    start_window(&windows_command(&program().to_string_lossy()))
}

/// Has the system stop a player that started with the computer, for one that
/// does not stop when it is asked to: a version before it had a window.
pub async fn stop_service() {
    if cfg!(target_os = "macos") {
        if let Ok(domain) = launchd_domain().await {
            let _ = run("launchctl", &["bootout", &format!("{domain}/{LABEL}")]).await;
        }
    } else if cfg!(target_os = "linux") {
        let _ = systemctl(&["stop", SERVICE]).await;
    }
}

/// Starts the window anew, in the place of this one. Returns only when that
/// fails.
pub fn restart_window(open: bool) -> Error {
    let args = if open { &WINDOW[..1] } else { &WINDOW[..] };
    let mut command = std::process::Command::new(program());
    command.args(args);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.exec().into()
    }
    #[cfg(not(unix))]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        match command.spawn() {
            Ok(_) => std::process::exit(0),
            Err(error) => error.into(),
        }
    }
}
