//! Plays JSMusicDB on a DAC, through mpv.
//!
//! Everything runs on one thread, in a `LocalSet`: what happens between two
//! `await`s happens in one go, and nothing needs a lock.

pub mod autostart;
pub mod collection;
pub mod config;
pub mod devices;
pub mod error;
pub mod filters;
pub mod http;
pub mod keeper;
pub mod library;
pub mod lock;
pub mod mpv;
pub mod output;
pub mod player;
pub mod receiver;
pub mod server;
pub mod setup;
pub mod sse;
pub mod system;
pub mod tasks;
pub mod tray;
pub mod types;
pub mod update;
pub mod window;
