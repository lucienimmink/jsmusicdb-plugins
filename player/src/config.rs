use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::error::{Error, Result};

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Output {
    /// The name in the app's "Play on" list.
    pub name: String,
    /// mpv's name of the audio device, such as `alsa/hw:CARD=II,DEV=0`.
    pub device: String,
    /// Other programs can use the device too, through the system's mixer.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub shared: bool,
    /// The same device in the other way; left out when it has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub other: Option<String>,
    pub client_id: String,
}

impl Output {
    /// The device in the other way, when it has one.
    pub fn switched(&self) -> Option<Self> {
        Some(Self {
            device: self.other.clone()?,
            other: Some(self.device.clone()),
            shared: !self.shared,
            ..self.clone()
        })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub server: String,
    pub jwt: String,
    pub refresh_token: String,
}

/// How the player runs when it is started from its window.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowSettings {
    /// The player is a program of its own, that goes on without the window.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background: Option<bool>,
    /// False when closing the window leaves nothing in the tray.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tray: Option<bool>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    #[serde(flatten)]
    pub account: Account,
    /// Each is a player of its own in the app.
    #[serde(default)]
    pub outputs: Vec<Output>,
    /// False when the program is not to update itself.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auto_update: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub window: Option<WindowSettings>,
    /// Of a newer version: it stays.
    #[serde(flatten)]
    pub rest: Map<String, Value>,
}

pub fn config_path() -> PathBuf {
    path_for(std::env::consts::OS, |name| std::env::var(name).ok())
}

pub fn path_for(system: &str, env: impl Fn(&str) -> Option<String>) -> PathBuf {
    let env = |name| env(name).filter(|value| !value.is_empty());
    if let Some(file) = env("JSMUSICDB_PLAYER_CONFIG") {
        return std::path::absolute(&file).unwrap_or_else(|_| file.into());
    }
    let home = || std::env::home_dir().unwrap_or_default();
    let folder = match system {
        "windows" => {
            env("APPDATA").map_or_else(|| home().join("AppData").join("Roaming"), PathBuf::from)
        }
        "macos" => home().join("Library").join("Application Support"),
        _ => env("XDG_CONFIG_HOME").map_or_else(|| home().join(".config"), PathBuf::from),
    };
    folder.join("jsmusicdb-player").join("config.json")
}

fn at(file: &Path) -> impl Fn(std::io::Error) -> Error {
    move |error| Error::new(format!("{}: {error}.", file.display()))
}

pub fn read_config(file: &Path) -> Result<Option<Config>> {
    let text = match fs::read_to_string(file) {
        Ok(text) => text,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(at(file)(error)),
    };
    let mut config: Config = serde_json::from_str(&text)
        .map_err(|error| Error::new(format!("{}: {error}.", file.display())))?;
    // the first version had one device
    let mut old = |name| match config.rest.remove(name) {
        Some(Value::String(text)) => Some(text),
        _ => None,
    };
    let (name, device, client_id) = (old("name"), old("device"), old("clientId"));
    if let (true, Some(name), Some(device), Some(client_id)) =
        (config.outputs.is_empty(), name, device, client_id)
    {
        config.outputs.push(Output {
            name,
            device,
            shared: false,
            other: None,
            client_id,
        });
    }
    Ok(Some(config))
}

/// A folder that only its owner can open.
pub fn create_private(folder: &Path) -> Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(folder).map_err(at(folder))
}

/// Readable by its owner only: it has the tokens. In one go, so it is never half written.
pub fn write_config(config: &Config, file: &Path) -> Result<()> {
    if let Some(folder) = file.parent() {
        create_private(folder)?;
    }
    let mut temporary = file.as_os_str().to_owned();
    temporary.push(format!(".{}.tmp", std::process::id()));
    let temporary = PathBuf::from(temporary);
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let text = format!("{}\n", serde_json::to_string_pretty(config)?);
    options
        .open(&temporary)
        .and_then(|mut to| to.write_all(text.as_bytes()))
        .map_err(at(&temporary))?;
    fs::rename(&temporary, file).map_err(at(file))
}

/// Only the tokens: the devices may have changed since the player started.
pub fn save_tokens(account: &Account, file: &Path) -> Result<()> {
    change(file, |config| {
        config.account.jwt.clone_from(&account.jwt);
        config
            .account
            .refresh_token
            .clone_from(&account.refresh_token);
    })
}

/// How one device is used now.
pub fn save_output(output: &Output, file: &Path) -> Result<()> {
    change(file, |config| {
        for each in &mut config.outputs {
            if each.client_id == output.client_id {
                let name = std::mem::take(&mut each.name);
                *each = Output {
                    name,
                    ..output.clone()
                };
            }
        }
    })
}

/// Another name for a device, which need not be on. The rest is as it is in
/// the file now: a player that runs may have written there.
pub fn rename_output(client_id: &str, name: &str, file: &Path) -> Result<()> {
    if let Some(config) = read_config(file)?
        && config
            .outputs
            .iter()
            .any(|output| output.name == name && output.client_id != client_id)
    {
        return Err(taken(name));
    }
    change(file, |config| {
        for output in &mut config.outputs {
            if output.client_id == client_id {
                output.name = name.into();
            }
        }
    })
}

/// In one go, without an `await`: each keeps what the one before it wrote.
pub fn change(file: &Path, edit: impl FnOnce(&mut Config)) -> Result<()> {
    if let Some(mut config) = read_config(file)? {
        edit(&mut config);
        write_config(&config, file)?;
    }
    Ok(())
}

/// What an audio device is called for the player alone, and shared: one of
/// them, or both.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Dac {
    pub description: String,
    pub exclusive: Option<String>,
    pub shared: Option<String>,
}

impl Dac {
    pub fn is_of(&self, output: &Output) -> bool {
        let device = if output.shared {
            &self.shared
        } else {
            &self.exclusive
        };
        device.as_ref() == Some(&output.device)
    }
}

pub fn output_of<'a>(outputs: &'a [Output], dac: &Dac) -> Option<&'a Output> {
    outputs.iter().find(|output| dac.is_of(output))
}

pub fn taken(name: &str) -> Error {
    Error::new(format!("There is already a player named {name}."))
}

/// With the device, or with its new name when it was there already. It begins
/// as the player's alone, if it can be.
pub fn with_output(outputs: &[Output], name: &str, dac: &Dac) -> Result<Vec<Output>> {
    let before = outputs.iter().position(|output| dac.is_of(output));
    if outputs
        .iter()
        .enumerate()
        .any(|(i, output)| output.name == name && Some(i) != before)
    {
        return Err(taken(name));
    }
    let mut outputs = outputs.to_vec();
    if let Some(i) = before {
        outputs[i].name = name.into();
        return Ok(outputs);
    }
    let (device, shared, other) = match (&dac.exclusive, &dac.shared) {
        (Some(exclusive), shared) => (exclusive, false, shared.clone()),
        (None, Some(shared)) => (shared, true, None),
        (None, None) => return Err(Error::new("The device has no name.")),
    };
    outputs.push(Output {
        name: name.into(),
        device: device.clone(),
        shared,
        other,
        client_id: new_client_id()?,
    });
    Ok(outputs)
}

/// The devices with what each is called in the other way. One that was there
/// twice, for the player alone and shared, is one from now on: the first of
/// those that is the player's alone.
pub fn pair_outputs(outputs: &[Output], dacs: &[Dac]) -> Vec<Output> {
    let paired: Vec<Output> = outputs
        .iter()
        .map(|output| {
            let dac = dacs.iter().find(|dac| dac.is_of(output));
            let other = dac.and_then(|dac| {
                if output.shared {
                    dac.exclusive.clone()
                } else {
                    dac.shared.clone()
                }
            });
            Output {
                // a device that is off now keeps what was found before
                other: other.or_else(|| output.other.clone()),
                ..output.clone()
            }
        })
        .collect();
    paired
        .iter()
        .filter(|output| {
            !output.shared
                || !paired
                    .iter()
                    .any(|each| !each.shared && each.other.as_ref() == Some(&output.device))
        })
        .cloned()
        .collect()
}

/// A random id by which the server knows this player.
pub fn new_client_id() -> Result<String> {
    let mut bytes = [0; 12];
    getrandom::fill(&mut bytes).map_err(|error| Error::new(format!("{error}.")))?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// `music.local:16882` and `https://music.example/` as the server's origin.
pub fn server_origin(text: &str) -> Result<String> {
    let text = text.trim();
    let lower = text.to_ascii_lowercase();
    let url = if lower.starts_with("http://") || lower.starts_with("https://") {
        Url::parse(text)
    } else {
        Url::parse(&format!("http://{text}"))
    };
    url.map(|url| url.origin().ascii_serialization())
        .map_err(|_| Error::new(format!("\"{text}\" is not the address of a server.")))
}
