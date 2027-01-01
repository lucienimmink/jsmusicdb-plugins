use std::io::{IsTerminal, Write};

use crate::config::{
    Config, Dac, config_path, output_of, read_config, server_origin, with_output, write_config,
};
use crate::devices::{before, list_dacs};
use crate::error::{Error, Result};
use crate::server::sign_in;

pub fn not_set_up() -> Error {
    Error::new("Not set up yet: run the setup first.")
}

fn read_line() -> Result<String> {
    let mut line = String::new();
    if std::io::stdin().read_line(&mut line)? == 0 {
        return Err(Error::new("Stopped: there is no answer."));
    }
    Ok(line.trim_end_matches(['\r', '\n']).to_owned())
}

fn ask(question: &str, fallback: Option<&str>) -> Result<String> {
    let fallback = fallback.unwrap_or_default();
    if fallback.is_empty() {
        print!("{question}: ");
    } else {
        print!("{question} [{fallback}]: ");
    }
    std::io::stdout().flush()?;
    let answer = read_line()?;
    Ok(match answer.trim() {
        "" => fallback.into(),
        answer => answer.into(),
    })
}

/// What is typed is not shown.
fn ask_secret(question: &str) -> Result<String> {
    let question = format!("{question}: ");
    if std::io::stdin().is_terminal() {
        return Ok(rpassword::prompt_password(question)?);
    }
    print!("{question}");
    std::io::stdout().flush()?;
    let secret = read_line();
    println!();
    secret
}

/// The place in the list of what is chosen.
fn choose(title: &str, labels: impl Iterator<Item = String>) -> Result<usize> {
    println!("\n{title}:");
    let mut count = 0;
    for label in labels {
        count += 1;
        println!("  {count}. {label}");
    }
    match ask("Number of the device", None)?.parse::<usize>() {
        Ok(number) if (1..=count).contains(&number) => Ok(number - 1),
        _ => Err(Error::new("There is no device with that number.")),
    }
}

pub fn dac_label(dac: &Dac) -> String {
    let always = if dac.exclusive.is_none() {
        " (always shared)"
    } else {
        ""
    };
    format!("{}{always}", dac.description)
}

/// Asks for a device and its name, and saves them.
async fn add_output(mut config: Config) -> Result<()> {
    let dacs = list_dacs().await?;
    if dacs.is_empty() {
        return Err(Error::new("mpv finds no audio device."));
    }
    let chosen = choose(
        "Audio devices",
        dacs.iter()
            .map(|dac| match output_of(&config.outputs, dac) {
                Some(output) => format!("{} (now {})", dac_label(dac), output.name),
                None => dac_label(dac),
            }),
    )?;
    let dac = &dacs[chosen];
    let fallback = match output_of(&config.outputs, dac) {
        Some(output) => output.name.clone(),
        None if config.outputs.is_empty() => {
            gethostname::gethostname().to_string_lossy().into_owned()
        }
        None => before(&dac.description, ',').to_owned(),
    };
    let name: String = ask("Name of this player", Some(&fallback))?
        .chars()
        .take(100)
        .collect();
    config.outputs = with_output(&config.outputs, &name, dac)?;
    save(&config)
}

fn save(config: &Config) -> Result<()> {
    let file = config_path();
    let first = read_config(&file)?.is_none_or(|config| config.outputs.is_empty());
    write_config(config, &file)?;
    let again = if first {
        ""
    } else {
        " If the player runs, start it again."
    };
    println!("\nSaved in {}.{again}", file.display());
    Ok(())
}

fn existing() -> Result<Config> {
    read_config(&config_path())?.ok_or_else(not_set_up)
}

/// Asks for the server and the account, and for a device when there is none.
pub async fn setup() -> Result<()> {
    let before = read_config(&config_path())?;
    let known = before.as_ref().map(|config| config.account.server.as_str());
    let server = server_origin(&ask("Address of your node-mp3stream server", known)?)?;
    let name = ask("Name of your account", None)?;
    let password = ask_secret("Password")?;
    let config = Config {
        account: sign_in(&server, &name, &password).await?,
        outputs: before.map(|config| config.outputs).unwrap_or_default(),
        ..Config::default()
    };
    if config.outputs.is_empty() {
        add_output(config).await
    } else {
        save(&config)
    }
}

/// Another device, with the same sign-in.
pub async fn add() -> Result<()> {
    add_output(existing()?).await
}

pub fn remove() -> Result<()> {
    let mut config = existing()?;
    let gone = choose(
        "Players",
        config.outputs.iter().map(|output| {
            let shared = if output.shared { " (shared)" } else { "" };
            format!("{}, {}{shared}", output.name, output.device)
        }),
    )?;
    config.outputs.remove(gone);
    save(&config)
}
