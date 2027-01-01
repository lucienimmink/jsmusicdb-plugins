//! The audio devices that mpv knows.

use std::collections::HashMap;
use std::future::Future;
use std::io::ErrorKind;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tokio::time::{sleep, timeout};

use crate::config::Dac;
use crate::error::{Error, Result};
use crate::system::{command, mpv_missing, mpv_path};

/// How long a stream that just stopped may still count as one that plays.
const IDLE: Duration = Duration::from_millis(300);

#[derive(Clone, Debug, PartialEq)]
pub struct AudioDevice {
    pub device: String,
    pub description: String,
}

impl AudioDevice {
    fn system() -> Self {
        Self {
            device: "auto".into(),
            description: "The default device of the system".into(),
        }
    }
}

/// A line of mpv's list: `  'alsa/x' (Its name)`.
fn device_line(line: &str) -> Option<(&str, &str)> {
    let text = line.trim_start();
    if text.len() == line.len() {
        return None;
    }
    let (device, rest) = text.strip_prefix('\'')?.split_once('\'')?;
    let description = rest.strip_prefix(" (")?.trim_end().strip_suffix(')')?;
    (!device.is_empty()).then_some((device, description))
}

/// The devices to choose from in mpv's list. On Linux that is the hardware
/// itself, or to share it, the devices of PipeWire or PulseAudio.
pub fn parse_devices(text: &str, system: &str, shared: bool) -> Vec<AudioDevice> {
    let all: Vec<_> = text.lines().filter_map(device_line).collect();
    // PipeWire has the same devices as PulseAudio too
    let pipewire = all
        .iter()
        .any(|(device, _)| device.starts_with("pipewire/"));
    let found = all.iter().filter_map(|&(device, description)| {
        match (system, shared) {
            ("linux", true) => device
                .starts_with(if pipewire { "pipewire/" } else { "pulse/" })
                .then(|| (device.to_owned(), description)),
            // plughw converts where the device can't; hw plays the file as it is
            ("linux", false) => device
                .strip_prefix("alsa/plughw:")
                .map(|card| (format!("alsa/hw:{card}"), before(description, '/'))),
            ("windows", _) => device
                .starts_with("wasapi/")
                .then(|| (device.to_owned(), description)),
            _ => device
                .starts_with("coreaudio/")
                .then(|| (device.to_owned(), description)),
        }
        .map(|(device, description)| AudioDevice {
            device,
            description: description.into(),
        })
    });
    shared
        .then(AudioDevice::system)
        .into_iter()
        .chain(found)
        .collect()
}

pub fn before(text: &str, end: char) -> &str {
    text.split(end).next().unwrap_or(text)
}

#[derive(Deserialize)]
struct Sink {
    name: String,
    #[serde(default)]
    state: String,
    #[serde(default)]
    properties: HashMap<String, serde_json::Value>,
}

/// The ALSA device behind each device of the mixer.
pub type Sinks = HashMap<String, String>;

/// From `pactl list sinks`.
pub fn parse_sinks(json: &str) -> Result<Sinks> {
    let sinks: Vec<Sink> = serde_json::from_str(json)?;
    Ok(sinks
        .into_iter()
        .filter_map(
            |Sink {
                 name, properties, ..
             }| {
                let of = |key| {
                    properties
                        .get(key)?
                        .as_str()
                        .filter(|text| !text.is_empty())
                };
                let device = format!("alsa/hw:CARD={},DEV={}", of("alsa.id")?, of("alsa.device")?);
                Some((name, device))
            },
        )
        .collect())
}

/// Each device once, with its names for the player alone and shared.
pub fn pair_devices(text: &str, system: &str, sinks: &Sinks) -> Vec<Dac> {
    let alone = parse_devices(text, system, false);
    let mut left = parse_devices(text, system, true);
    // the device for the player alone that is this one of the mixer
    let behind = |shared: &AudioDevice| -> Option<String> {
        if system != "linux" {
            return Some(shared.device.clone());
        }
        let name = shared.device.split_once('/').map_or("", |(_, name)| name);
        if let Some(known) = sinks.get(name) {
            return Some(known.clone());
        }
        // without pactl: by the name of the card, when only one has it
        let description = format!("{} ", shared.description);
        let mut cards = alone.iter().filter(|each| {
            description.starts_with(&format!("{} ", before(&each.description, ',')))
        });
        match (cards.next(), cards.next()) {
            (Some(card), None) => Some(card.device.clone()),
            _ => None,
        }
    };
    let mut dacs: Vec<Dac> = alone
        .iter()
        .map(
            |AudioDevice {
                 device,
                 description,
             }| {
                let same = left
                    .iter()
                    .position(|each| behind(each).as_ref() == Some(device));
                Dac {
                    description: description.clone(),
                    exclusive: Some(device.clone()),
                    shared: same.map(|i| left.remove(i).device),
                }
            },
        )
        .collect();
    dacs.extend(left.into_iter().map(|each| Dac {
        description: each.description,
        exclusive: None,
        shared: Some(each.device),
    }));
    dacs
}

async fn device_list() -> Result<String> {
    let output = command(mpv_path())
        .args(["--no-config", "--audio-device=help"])
        .output()
        .await
        .map_err(|error| match error.kind() {
            ErrorKind::NotFound => Error::new(mpv_missing(std::env::consts::OS)),
            _ => error.into(),
        })?;
    if !output.status.success() {
        return Err(Error::new(format!(
            "mpv does not list the audio devices. {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

async fn pactl(args: &[&str], limit: Duration) -> Result<String> {
    let output = timeout(limit, command("pactl").args(args).output())
        .await
        .map_err(|_| Error::new("pactl does not answer."))??;
    if !output.status.success() {
        return Err(Error::new("pactl failed."));
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub async fn list_dacs() -> Result<Vec<Dac>> {
    let text = device_list().await?;
    let sinks = if cfg!(target_os = "linux") {
        pactl(&["-f", "json", "list", "sinks"], Duration::from_secs(5))
            .await
            .and_then(|json| parse_sinks(&json))
            // no pactl, or one that doesn't know JSON
            .unwrap_or_default()
    } else {
        Sinks::new()
    };
    Ok(pair_devices(&text, std::env::consts::OS, &sinks))
}

/// Has PipeWire let go of a device that nothing plays on any more: by itself
/// that takes it 5 seconds, in which nobody can have the device alone. One that
/// another program plays on stays as it is. PipeWire opens it again for who
/// plays on it next; PulseAudio would not, so that one is left to itself.
pub async fn free_device(device: &str) {
    free_device_with(device, |args: Vec<String>| async move {
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        pactl(&args, Duration::from_secs(2)).await
    })
    .await;
}

pub async fn free_device_with<F>(device: &str, run: impl Fn(Vec<String>) -> F)
where
    F: Future<Output = Result<String>>,
{
    let Some(name) = device
        .strip_prefix("pipewire/")
        .filter(|name| !name.is_empty())
    else {
        return;
    };
    let run = |args: &[&str]| run(args.iter().map(|&arg| arg.to_owned()).collect());
    let until = Instant::now() + IDLE;
    // without pactl, the player tries until the device is free
    while let Ok(json) = run(&["-f", "json", "list", "sinks"]).await {
        let sinks: Vec<Sink> = serde_json::from_str(&json).unwrap_or_default();
        let state = sinks
            .iter()
            .find(|sink| sink.name == name)
            .map_or("", |sink| sink.state.as_str());
        if state == "IDLE" {
            let _ = run(&["suspend-sink", name, "1"]).await;
        }
        if state != "RUNNING" || Instant::now() > until {
            return;
        }
        sleep(Duration::from_millis(20)).await;
    }
}
