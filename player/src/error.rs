use std::fmt;

use crate::types::ErrorCode;

pub type Result<T> = std::result::Result<T, Error>;

/// What went wrong, in words for who uses the player.
#[derive(Clone, Debug, PartialEq)]
pub struct Error {
    pub message: String,
    /// The code the app gets, for a command that could not be carried out.
    pub code: Option<ErrorCode>,
    /// The device is in use: it may be free in a moment.
    pub busy: bool,
    /// The server no longer knows this player: only signing in again helps.
    pub signed_out: bool,
}

impl Error {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            code: None,
            busy: false,
            signed_out: false,
        }
    }

    pub fn coded(code: ErrorCode, message: impl Into<String>) -> Self {
        Self {
            code: Some(code),
            ..Self::new(message)
        }
    }

    pub fn signed_out() -> Self {
        Self {
            signed_out: true,
            ..Self::new("Signed out by the server. Run the setup again.")
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        Self::new(format!("{error}."))
    }
}

impl From<serde_json::Error> for Error {
    fn from(error: serde_json::Error) -> Self {
        Self::new(format!("This is not the JSON it should be: {error}."))
    }
}

impl From<reqwest::Error> for Error {
    fn from(error: reqwest::Error) -> Self {
        if error.is_timeout() {
            return Self::new("The server does not answer in time.");
        }
        // the deepest one says why: the others say that a request failed
        let mut reason: &dyn std::error::Error = &error;
        while let Some(source) = reason.source() {
            reason = source;
        }
        Self::new(format!("{reason}."))
    }
}
