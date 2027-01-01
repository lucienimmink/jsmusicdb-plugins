use std::collections::{BTreeMap, HashMap};
use std::rc::Rc;

use serde::{Deserialize, Deserializer};
use serde_json::Value;

use crate::error::{Error, Result};

/// What the player needs of a track in the collection.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Track {
    pub id: String,
    pub title: String,
    /// In the music folder, as `POST /api/media` wants it.
    pub path: String,
    /// Where it is in its file, in seconds, for a track of a cue sheet.
    pub start: Option<f64>,
    pub end: Option<f64>,
    pub duration_ms: Option<i64>,
    /// In Hz.
    pub sample_rate: Option<f64>,
    /// The key of its album.
    pub album: Option<String>,
    /// ReplayGain, in dB.
    pub track_gain: Option<f64>,
    pub album_gain: Option<f64>,
}

impl Track {
    pub fn length_ms(&self) -> Option<i64> {
        match self.end {
            Some(end) => Some(to_ms(end - self.start.unwrap_or(0.0))),
            None => self.duration_ms,
        }
    }
}

/// Seconds as whole milliseconds.
pub fn to_ms(seconds: f64) -> i64 {
    (seconds * 1000.0).round() as i64
}

pub type Tracks = HashMap<String, Rc<Track>>;

/// One odd value in a tag is no reason to play nothing at all.
fn number<'de, D: Deserializer<'de>>(from: D) -> std::result::Result<Option<f64>, D::Error> {
    Ok(Value::deserialize(from)?.as_f64())
}
fn text<'de, D: Deserializer<'de>>(from: D) -> std::result::Result<Option<String>, D::Error> {
    Ok(match Value::deserialize(from)? {
        Value::String(text) => Some(text),
        _ => None,
    })
}

#[derive(Deserialize)]
struct SourceTrack {
    id: String,
    #[serde(default, deserialize_with = "text")]
    title: Option<String>,
    file: String,
    #[serde(default, deserialize_with = "number")]
    duration: Option<f64>,
    #[serde(default, deserialize_with = "number")]
    start: Option<f64>,
    #[serde(default, deserialize_with = "number")]
    end: Option<f64>,
    #[serde(default, deserialize_with = "number")]
    samplerate: Option<f64>,
    #[serde(default, deserialize_with = "number")]
    trackgain: Option<f64>,
}

#[derive(Deserialize)]
struct SourceAlbum {
    folder: String,
    #[serde(default, deserialize_with = "number")]
    albumgain: Option<f64>,
    tracks: Vec<SourceTrack>,
}

#[derive(Deserialize)]
struct Source {
    version: u32,
    albums: BTreeMap<String, SourceAlbum>,
}

/// The tracks of `node-music.v2.json` by id.
pub fn parse_collection(json: &[u8]) -> Result<Tracks> {
    let wrong = || Error::new("The server's collection is not in format 2: update node-mp3stream.");
    let source: Source = serde_json::from_slice(json).map_err(|error| {
        if error.is_data() {
            wrong()
        } else {
            error.into()
        }
    })?;
    if source.version != 2 {
        return Err(wrong());
    }
    let some = |value: Option<f64>| value.filter(|value| *value != 0.0);
    let mut tracks = Tracks::new();
    for (key, album) in source.albums {
        for track in album.tracks {
            tracks.insert(
                track.id.clone(),
                Rc::new(Track {
                    id: track.id,
                    path: path(&album.folder, &track.file),
                    title: track.title.unwrap_or(track.file),
                    start: track.start,
                    end: track.end,
                    duration_ms: some(track.duration).map(|ms| ms.round() as i64),
                    sample_rate: some(track.samplerate),
                    album: Some(key.clone()),
                    track_gain: some(track.trackgain),
                    album_gain: some(album.albumgain),
                }),
            );
        }
    }
    Ok(tracks)
}

/// With one slash between the parts, whatever the folder has.
fn path(folder: &str, file: &str) -> String {
    let mut path = String::with_capacity(folder.len() + file.len() + 2);
    for c in ["/", folder, "/", file].into_iter().flat_map(str::chars) {
        if c != '/' || !path.ends_with('/') {
            path.push(c);
        }
    }
    path
}
