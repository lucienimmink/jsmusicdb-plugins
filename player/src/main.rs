use std::cell::{Cell, OnceCell, RefCell};
use std::io::{IsTerminal, Write};
use std::rc::Rc;
use std::time::Duration;

use futures_util::FutureExt;
use futures_util::future::join_all;
use tokio_util::sync::CancellationToken;

use jsmusicdb_player::autostart::{autostart, autostart_off, restart, restart_window};
use jsmusicdb_player::config::{
    Config, Output, config_path, pair_outputs, read_config, save_output, save_tokens, write_config,
};
use jsmusicdb_player::devices::list_dacs;
use jsmusicdb_player::error::{Error, Result};
use jsmusicdb_player::keeper::{End, PLAYER_PART, UPDATED, WINDOW_PART, keep};
use jsmusicdb_player::library::ServerLibrary;
use jsmusicdb_player::lock::{STOP, lock, lock_and_hear};
use jsmusicdb_player::mpv::MpvProcess;
use jsmusicdb_player::output::{ANSWER, OutputSwitch, OutputSwitchOptions};
use jsmusicdb_player::player::{Player, PlayerOptions};
use jsmusicdb_player::receiver::{Receiver, ReceiverOptions, ReceiverServer};
use jsmusicdb_player::server::Server;
use jsmusicdb_player::setup::{add, dac_label, not_set_up, remove, rename, setup};
use jsmusicdb_player::system::{IS_PROGRAM, VERSION, from_package, program, program_folder};
use jsmusicdb_player::tray::beside_tray;
use jsmusicdb_player::update::{
    AutoUpdateOptions, DOWNLOADS, auto_update, clean_up, find_update, install, releases,
};
use jsmusicdb_player::window;

const USAGE: &str = "Usage: jsmusicdb-player [command]

  (none)          Play what JSMusicDB sends, until Ctrl+C
  window          Show a window with the devices and the settings
  setup           Sign in, and choose the audio device
  add             Add another audio device
  rename          Give an audio device another name, also while it is off
  remove          Remove an audio device
  devices         List the audio devices
  autostart       Start now, and each time you sign in to this computer
  autostart off   No longer do that
  update          Get the newest version now
  update off      No longer update by itself; \"update on\" undoes that
  --version       Which version this is";

fn log(message: &str) {
    // whoever reads it may be gone: that is no reason to stop the music
    let _ = writeln!(
        std::io::stdout(),
        "{}  {message}",
        chrono::Local::now().format("%H:%M:%S")
    );
}

/// The settings; the first time, it asks for them.
async fn settings() -> Result<Config> {
    let read =
        || Ok::<_, Error>(read_config(&config_path())?.filter(|config| !config.outputs.is_empty()));
    if let Some(config) = read()? {
        return Ok(config);
    }
    if !std::io::stdin().is_terminal() {
        return Err(not_set_up());
    }
    println!("Welcome. A few questions first.\n");
    setup().await?;
    read()?.ok_or_else(not_set_up)
}

/// Installs a newer version when there is one, and says which.
async fn update(only_if_on: bool) -> Result<Option<String>> {
    let folder = program_folder();
    if !from_package() {
        clean_up(folder).await;
    }
    // it may have been turned off while the player runs
    if only_if_on && read_config(&config_path())?.is_some_and(|it| it.auto_update == Some(false)) {
        return Ok(None);
    }
    let releases = releases();
    let Some(release) = find_update(VERSION, &releases).await? else {
        return Ok(None);
    };
    if from_package() {
        log(&new_package(&release.version));
        return Ok(None);
    }
    let name = program().file_name().unwrap_or_default();
    install(&release, folder, name, &releases).await?;
    Ok(Some(release.version))
}

fn new_package(version: &str) -> String {
    format!("Version {version} is here. Get the package, and install it: {DOWNLOADS}")
}

async fn update_now() -> Result<String> {
    if !IS_PROGRAM {
        return Ok("This player runs from its source: update that with git pull.".into());
    }
    if from_package() {
        let newer = find_update(VERSION, &releases()).await?;
        return Ok(newer.map_or_else(
            || format!("Version {VERSION} is the newest."),
            |release| new_package(&release.version),
        ));
    }
    let lock = lock(&config_path()).await.map_err(|error| {
        Error::new(format!(
            "{error} It updates by itself once nothing plays. To do it now, stop it first."
        ))
    })?;
    let updated = update(false).await;
    lock.release().await;
    Ok(match updated? {
        Some(version) => format!("Updated to version {version}."),
        None => format!("Version {VERSION} is the newest."),
    })
}

fn set_auto_update(on: bool) -> Result<String> {
    let file = config_path();
    let mut config = read_config(&file)?.ok_or_else(not_set_up)?;
    config.auto_update = (!on).then_some(false);
    write_config(&config, &file)?;
    let now = match (from_package(), on) {
        (false, true) => "updates itself",
        (false, false) => "no longer updates itself",
        (true, true) => "looks for new versions",
        (true, false) => "no longer looks for new versions",
    };
    Ok(format!("The player {now}."))
}

/// The devices, each with what it is called in the other way, if it has one.
async fn paired(config: &mut Config) -> Result<()> {
    let dacs = list_dacs().await.unwrap_or_default();
    let outputs = pair_outputs(&config.outputs, &dacs);
    if outputs != config.outputs {
        config.outputs = outputs;
        write_config(config, &config_path())?;
    }
    Ok(())
}

/// Cancels `stop` when the player is asked to stop; the second time it stops
/// at once.
#[cfg(unix)]
fn stop_on_signals(stop: &CancellationToken) -> Result<()> {
    use tokio::signal::unix::{SignalKind, signal};

    for kind in [
        SignalKind::interrupt(),
        SignalKind::terminate(),
        SignalKind::hangup(),
    ] {
        let mut signals = signal(kind)?;
        let stop = stop.clone();
        tokio::task::spawn_local(async move {
            signals.recv().await;
            stop.cancel();
            signals.recv().await;
            std::process::exit(128 + kind.as_raw_value());
        });
    }
    Ok(())
}

#[cfg(windows)]
fn stop_on_signals(stop: &CancellationToken) -> Result<()> {
    use tokio::signal::windows::{ctrl_break, ctrl_c, ctrl_close};

    macro_rules! on {
        ($signals:expr) => {
            let (mut signals, stop) = ($signals?, stop.clone());
            tokio::task::spawn_local(async move {
                signals.recv().await;
                stop.cancel();
                signals.recv().await;
                std::process::exit(1);
            });
        };
    }
    on!(ctrl_c());
    on!(ctrl_break());
    on!(ctrl_close());
    Ok(())
}

/// What the players have in common.
struct Shared {
    server: Rc<Server>,
    address: String,
    library: Rc<ServerLibrary>,
    stop: CancellationToken,
    players: RefCell<Vec<Rc<Player>>>,
    /// More than one: then each says its name.
    several: bool,
}

/// Plays on one device, until it is to stop.
async fn play(shared: Rc<Shared>, output: Output, first: bool) -> Result<()> {
    let name = output.name.clone();
    let several = shared.several;
    let say: Rc<dyn Fn(&str)> = Rc::new(move |message| {
        if several {
            log(&format!("{name}: {message}"));
        } else {
            log(message);
        }
    });
    let speak = || -> Box<dyn Fn(&str)> {
        let say = say.clone();
        Box::new(move |message| say(message))
    };
    // these know each other: each is there before anything happens
    let device: Rc<OnceCell<Rc<OutputSwitch>>> = Rc::default();
    let the_device = {
        let device = device.clone();
        move || device.get().expect("made below").clone()
    };
    let mpv = MpvProcess::new(output.target(), &[]);
    let connection = {
        let the_device = the_device.clone();
        shared.server.output(&output, move || the_device().state())
    };
    let receiver = Receiver::new(ReceiverOptions {
        log: say.clone(),
        switch_to: Box::new(move |mode| the_device().to(mode).boxed_local()),
        rescanned: {
            let library = shared.library.clone();
            Box::new(move || {
                // they share the collection
                if first {
                    let loading = library.refresh();
                    tokio::task::spawn_local(async move {
                        if let Err(error) = loading.await {
                            log(&error.message);
                        }
                    });
                }
            })
        },
        ..ReceiverOptions::new(Rc::new(connection.clone()))
    });
    let player = Player::new(PlayerOptions {
        log: speak(),
        shared: output.shared,
        changed: {
            let receiver = receiver.clone();
            Box::new(move |state| receiver.changed(state))
        },
        ..PlayerOptions::new(mpv.clone(), Rc::new(shared.library.clone()))
    });
    let switch = OutputSwitch::new(OutputSwitchOptions {
        output: output.clone(),
        switch_to: {
            let player = player.clone();
            Box::new(move |target, back| {
                let player = player.clone();
                async move { player.switch_to(target, back).await }.boxed_local()
            })
        },
        register: Box::new(move || connection.register()),
        save: Box::new(|output| save_output(output, &config_path())),
        log: speak(),
        answer: ANSWER,
    });
    let _ = device.set(switch);
    shared.players.borrow_mut().push(player.clone());
    receiver.attach(player);
    log(&format!(
        "{} on {}{}, for {}",
        output.name,
        output.device,
        if output.shared { " (shared)" } else { "" },
        shared.address
    ));
    let end = receiver.run(shared.stop.clone()).await;
    // signed out: that goes for all of them
    shared.stop.cancel();
    mpv.close().await;
    end
}

/// Plays until it is to stop; the answer is the program's exit code. With a
/// window, it also stops when that is gone.
async fn run(with_window: bool) -> Result<i32> {
    let mut config = settings().await?;
    let stop = CancellationToken::new();
    let asked = stop.clone();
    let lock = lock_and_hear(&config_path(), move |word| {
        if word == STOP {
            asked.cancel();
        }
    })
    .await?;
    paired(&mut config).await?;
    let server = Server::new(
        config.account.clone(),
        Box::new(|account| save_tokens(account, &config_path())),
    )?;
    stop_on_signals(&stop)?;
    if with_window {
        let stop = stop.clone();
        tokio::task::spawn_local(async move {
            let _ = tokio::io::copy(&mut tokio::io::stdin(), &mut tokio::io::sink()).await;
            stop.cancel();
        });
    }
    let shared = Rc::new(Shared {
        library: Rc::new(ServerLibrary::new(Rc::new(server.clone()))),
        server,
        address: config.account.server.clone(),
        stop: stop.clone(),
        players: RefCell::default(),
        several: config.outputs.len() > 1,
    });
    drop(shared.library.refresh());
    let updated = Rc::new(Cell::new(false));
    if IS_PROGRAM {
        let (shared, updated) = (shared.clone(), updated.clone());
        tokio::task::spawn_local(async move {
            let busy = || shared.players.borrow().iter().any(|player| player.loaded());
            let ready = auto_update(
                shared.stop.clone(),
                AutoUpdateOptions {
                    update: async || update(true).await,
                    busy,
                    log,
                    every: Duration::from_secs(6 * 60 * 60),
                    idle: Duration::from_secs(30),
                    look: Duration::from_secs(1),
                },
            )
            .await;
            if ready {
                updated.set(true);
                shared.stop.cancel();
            }
        });
    }
    let ends = join_all(
        config
            .outputs
            .into_iter()
            .enumerate()
            .map(|(i, output)| play(shared.clone(), output, i == 0)),
    )
    .await;
    ends.into_iter().collect::<Result<()>>()?;
    if updated.get() {
        log("Starting the new version.");
        lock.release().await;
        if with_window {
            return Ok(UPDATED);
        }
        return Err(restart());
    }
    Ok(0)
}

/// The window, and what belongs to it, until the user quits.
async fn keep_window(hidden: bool) -> Result<()> {
    let stop = CancellationToken::new();
    stop_on_signals(&stop)?;
    match keep(config_path(), hidden, stop).await? {
        End::Quit => Ok(()),
        End::Updated { open } => Err(restart_window(open)),
    }
}

/// How Windows started the program, when that was not in a terminal.
#[cfg_attr(not(windows), allow(dead_code))]
enum Opened {
    DoubleClick,
    /// With the computer, or after an update: the player alone.
    Minimised,
}

#[cfg(windows)]
fn opened() -> Option<Opened> {
    use windows_sys::Win32::System::Console::GetConsoleProcessList;
    use windows_sys::Win32::System::Threading::{
        GetStartupInfoW, STARTF_USESHOWWINDOW, STARTUPINFOW,
    };

    const MINIMISED: [u16; 3] = [2, 6, 7];
    let mut ids = [0; 2];
    // SAFETY: both only write to what they are given, which is as large as they
    // are told
    let (programs, info) = unsafe {
        let mut info: STARTUPINFOW = std::mem::zeroed();
        GetStartupInfoW(&raw mut info);
        (GetConsoleProcessList(ids.as_mut_ptr(), 2), info)
    };
    let minimised =
        info.dwFlags & STARTF_USESHOWWINDOW != 0 && MINIMISED.contains(&info.wShowWindow);
    (programs == 1).then_some(if minimised {
        Opened::Minimised
    } else {
        Opened::DoubleClick
    })
}

#[cfg(not(windows))]
fn opened() -> Option<Opened> {
    None
}

/// Closes the black window that Windows opened for this program alone.
fn without_console() {
    #[cfg(windows)]
    // SAFETY: nothing else runs yet that uses the console; without one it does
    // nothing
    unsafe {
        use windows_sys::Win32::System::Console::{
            FreeConsole, GetConsoleProcessList, STD_ERROR_HANDLE, STD_INPUT_HANDLE,
            STD_OUTPUT_HANDLE, SetStdHandle,
        };

        let mut ids = [0; 2];
        if GetConsoleProcessList(ids.as_mut_ptr(), 2) == 1 {
            FreeConsole();
            // these are closed now, and soon the numbers of something else: a
            // program that is started would get that, which Windows refuses
            for handle in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
                SetStdHandle(handle, std::ptr::null_mut());
            }
        }
    }
}

/// Does what is asked; the answer is the program's exit code.
async fn start(args: &[&str]) -> Result<i32> {
    match args {
        [] => return run(false).await,
        [PLAYER_PART] => return run(true).await,
        ["window", ..] => keep_window(args.contains(&"--tray")).await?,
        ["setup", ..] => setup().await?,
        ["add", ..] => add().await?,
        ["rename"] => println!("{}", rename(None)?),
        ["rename", old, new] => println!("{}", rename(Some((old, new)))?),
        ["remove", ..] => remove()?,
        ["autostart", "off", ..] => println!("{}", autostart_off().await?),
        ["autostart", ..] => {
            settings().await?;
            println!("{}", autostart().await?);
        }
        ["update", "on", ..] => println!("{}", set_auto_update(true)?),
        ["update", "off", ..] => println!("{}", set_auto_update(false)?),
        ["update", ..] => println!("{}", update_now().await?),
        ["--version", ..] => println!("{VERSION}"),
        ["devices", ..] => {
            for dac in list_dacs().await? {
                let mut lines = vec![dac_label(&dac)];
                lines.extend(dac.exclusive);
                lines.extend(dac.shared);
                lines.dedup();
                println!("{}", lines.join("\n    "));
            }
        }
        _ => {
            println!("{USAGE}");
            return Ok(if args[0] == "--help" { 0 } else { 1 });
        }
    }
    Ok(0)
}

fn main() {
    // where it is now: an update moves it
    program();
    let args: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    let mut args: Vec<&str> = args.iter().map(String::as_str).collect();
    if args.is_empty() {
        match opened() {
            Some(Opened::DoubleClick) => args.push("window"),
            Some(Opened::Minimised) => without_console(),
            None => {}
        }
    }
    match args.as_slice() {
        [WINDOW_PART] => {
            if let Err(error) = window::show() {
                eprintln!("{error}");
                std::process::exit(1);
            }
        }
        ["window", ..] => {
            without_console();
            let args: Vec<String> = args.iter().map(|&arg| arg.into()).collect();
            beside_tray(move || run_to_end(&args.iter().map(String::as_str).collect::<Vec<_>>()));
        }
        args => run_to_end(args),
    }
}

fn run_to_end(args: &[&str]) {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("the system lets a program wait");
    let code = match tokio::task::LocalSet::new().block_on(&runtime, start(args)) {
        Ok(code) => code,
        Err(error) => {
            eprintln!("{error}");
            // started with a double click, its window would be gone before it is read
            if cfg!(windows) && IS_PROGRAM && args.is_empty() && std::io::stdin().is_terminal() {
                println!("\nPress Enter to close.");
                let _ = std::io::stdin().read_line(&mut String::new());
            }
            1
        }
    };
    // the event stream's sockets would keep it alive
    std::process::exit(code);
}
