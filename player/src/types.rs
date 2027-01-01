//! What the player uses of node-mp3stream's API (its openapi.yaml, 8.3.0 on;
//! `sound` 8.9.0, `output` 8.10.0, `bufferedMs` 9.1.0).

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Transport {
    Playing,
    Paused,
    Stopped,
    Transitioning,
    Error,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    TargetUnavailable,
    MediaNotFound,
    MediaNotReachable,
    TakenOver,
    InternalError,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackState {
    pub transport: Transport,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track_id: Option<String>,
    /// In ms from the start of the track.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position_ms: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
    /// How far the track has loaded, from its start (9.1.0).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub buffered_ms: Option<i64>,
}

impl PlaybackState {
    pub fn only(transport: Transport) -> Self {
        Self {
            transport,
            track_id: None,
            position_ms: None,
            duration_ms: None,
            buffered_ms: None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HandoverPlaylist {
    pub track_ids: Vec<String>,
    pub index: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OutputMode {
    Exclusive,
    Shared,
}

/// How the player uses its audio device, for the app.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputState {
    pub mode: OutputMode,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub can_switch: bool,
    /// Why it is not in the mode that was asked for last.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub problem: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CommandType {
    Load,
    Play,
    Pause,
    Stop,
    Seek,
    Next,
    Sound,
    Output,
    /// Of a newer server.
    #[serde(other)]
    Unknown,
}

/// A `playback.command` event: what another device asks of this one.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Command {
    pub request_id: String,
    #[serde(rename = "type")]
    pub kind: CommandType,
    pub from: Option<String>,
    pub track_id: Option<String>,
    pub next: Option<Vec<String>>,
    pub playlist: Option<HandoverPlaylist>,
    pub position_ms: Option<f64>,
    pub autoplay: Option<bool>,
    /// As it came: one that is not right still gets an answer.
    pub sound: Option<Value>,
    pub mode: Option<OutputMode>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Problem {
    pub code: ErrorCode,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub request_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Problem>,
    pub state: PlaybackState,
}
