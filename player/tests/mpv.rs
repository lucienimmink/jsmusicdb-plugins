//! With mpv itself, which writes what a DAC would get to a file.

mod common;

use std::cell::{Cell, RefCell};
use std::f64::consts::{PI, SQRT_2};
use std::process::Command;
use std::rc::Rc;
use std::time::Duration;

use common::{pause, read_request, run};
use futures_util::FutureExt;
use futures_util::future::{LocalBoxFuture, join_all};
use jsmusicdb_player::collection::Track;
use jsmusicdb_player::error::{Error, Result};
use jsmusicdb_player::filters::{Band, BandType, Equalizer, Sound};
use jsmusicdb_player::mpv::{Mpv, MpvProcess, Signal, Target};
use jsmusicdb_player::player::{Library, LoadOptions, Player, PlayerOptions, Upcoming};
use jsmusicdb_player::types::Transport;
use serde_json::json;
use tokio::io::AsyncWriteExt;
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;
use tokio::task::spawn_local;

const HEADER: usize = 44;
const FRAME: usize = 6;

/// Runs a test that needs mpv, when it is there.
fn with_mpv(test: impl Future<Output = ()>) {
    let installed = Command::new("mpv")
        .args(["--no-config", "--version"])
        .output()
        .is_ok_and(|output| output.status.success());
    if !installed {
        let required = std::env::var("PLAYER_MPV").is_ok_and(|value| value == "required");
        assert!(!required, "mpv is not installed");
        eprintln!("skipped: mpv is not installed");
        return;
    }
    run(async {
        tokio::time::timeout(Duration::from_secs(60), test)
            .await
            .expect("it takes too long");
    });
}

/// A file of this many bytes of sound, still silent.
fn wav(rate: usize, channels: usize, bits: usize, length: usize) -> Vec<u8> {
    let frame = channels * bits / 8;
    let mut file = Vec::with_capacity(HEADER + length);
    let number = |value: usize| (value as u32).to_le_bytes();
    let short = |value: usize| (value as u16).to_le_bytes();
    file.extend(b"RIFF");
    file.extend(number(HEADER + length - 8));
    file.extend(b"WAVEfmt ");
    file.extend(number(16));
    file.extend(short(1));
    file.extend(short(channels));
    file.extend(number(rate));
    file.extend(number(rate * frame));
    file.extend(short(frame));
    file.extend(short(bits));
    file.extend(b"data");
    file.extend(number(length));
    file
}

/// Stereo noise in 24 bits: any frame lost, doubled or changed shows.
fn noise(rate: usize, frames: usize, seed: u32) -> Vec<u8> {
    let mut file = wav(rate, 2, 24, frames * FRAME);
    let mut value = seed;
    for _ in 0..frames * FRAME {
        value = value.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        file.push((value >> 16) as u8);
    }
    file
}

/// A tone of 32 bits for each channel, with these peaks.
fn tones(rate: usize, seconds: usize, hertz: f64, peaks: &[f64]) -> Vec<u8> {
    let frames = rate * seconds;
    let mut file = wav(rate, peaks.len(), 32, frames * peaks.len() * 4);
    for i in 0..frames {
        let wave = (2.0 * PI * hertz * i as f64 / rate as f64).sin();
        for peak in peaks {
            let sample = (peak * 2_f64.powi(31) * wave).round() as i32;
            file.extend(sample.to_le_bytes());
        }
    }
    file
}

type Files = Vec<(&'static str, Vec<u8>)>;

struct Music {
    tracks: Vec<Rc<Track>>,
    address: String,
}

impl Library for Music {
    fn track(&self, id: &str) -> LocalBoxFuture<'static, Result<Option<Rc<Track>>>> {
        let track = self.tracks.iter().find(|track| track.id == id).cloned();
        async { Ok(track) }.boxed_local()
    }
    fn media_url(&self, path: &str) -> LocalBoxFuture<'static, Result<String>> {
        let url = format!("{}{path}", self.address);
        async { Ok(url) }.boxed_local()
    }
}

/// Gives a file in parts of 25 ms each: mpv writes a file as fast as it gets
/// the music.
async fn give(mut socket: TcpStream, files: Rc<Files>, parts: usize) -> Option<()> {
    let request = read_request(&mut socket).await?;
    let (_, file) = files.iter().find(|(name, _)| *name == request.path)?;
    let range = request.header("range");
    let start: usize = range
        .and_then(|range| {
            range
                .strip_prefix("bytes=")?
                .split('-')
                .next()?
                .parse()
                .ok()
        })
        .unwrap_or(0);
    let size = file.len();
    let mut head = format!(
        "HTTP/1.1 {} X\r\nContent-Type: audio/wav\r\nAccept-Ranges: bytes\r\nConnection: close\r\nContent-Length: {}\r\n",
        if range.is_some() { 206 } else { 200 },
        size - start
    );
    if range.is_some() {
        head += &format!("Content-Range: bytes {start}-{}/{size}\r\n", size - 1);
    }
    head += "\r\n";
    socket.write_all(head.as_bytes()).await.ok()?;
    for part in file[start..].chunks(size.div_ceil(parts)) {
        socket.write_all(part).await.ok()?;
        pause(25).await;
    }
    Some(())
}

struct Play {
    files: Files,
    tracks: Vec<Track>,
    shared: bool,
    /// At the start, and from halfway each next one, a while apart.
    sounds: Vec<Sound>,
    parts: usize,
}

impl Play {
    fn new(files: Files, tracks: Vec<Track>) -> Self {
        Self {
            files,
            tracks,
            shared: false,
            sounds: Vec::new(),
            parts: 40,
        }
    }

    fn shared(files: Files, tracks: Vec<Track>, sounds: Vec<Sound>) -> Self {
        Self {
            shared: true,
            sounds,
            ..Self::new(files, tracks)
        }
    }

    /// What went to the device for these tracks, back in 24 bits.
    async fn played(self) -> Vec<u8> {
        let folder = tempfile::tempdir().unwrap();
        let output = folder.path().join("out.pcm");
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let (files, parts) = (Rc::new(self.files), self.parts);
        spawn_local(async move {
            loop {
                let (socket, _) = listener.accept().await.unwrap();
                spawn_local(give(socket, files.clone(), parts));
            }
        });
        let target = Target {
            device: "auto".into(),
            shared: self.shared,
        };
        let mpv = MpvProcess::new(
            target,
            &[
                "--ao=pcm",
                "--ao-pcm-waveheader=no",
                "--audio-format=s32",
                &format!("--ao-pcm-file={}", output.display()),
            ],
        );
        let ids: Vec<String> = self.tracks.iter().map(|track| track.id.clone()).collect();
        let order: Rc<RefCell<Vec<String>>> = Rc::default();
        let (end, ended) = oneshot::channel();
        let end = Rc::new(Cell::new(Some(end)));
        let finish = move |result: Result<()>| {
            if let Some(end) = end.take() {
                let _ = end.send(result);
            }
        };
        let mut sounds = self.sounds.into_iter();
        let first = sounds.next();
        let player = Rc::new_cyclic(|me: &std::rc::Weak<RefCell<Option<Rc<Player>>>>| {
            let (me, order, finish) = (me.clone(), order.clone(), finish.clone());
            let changes = RefCell::new(sounds);
            let change_at = Rc::new(Cell::new(1500));
            let library = Music {
                tracks: self.tracks.into_iter().map(Rc::new).collect(),
                address,
            };
            RefCell::new(Some(Player::new(PlayerOptions {
                start: Duration::from_secs(15),
                shared: self.shared,
                changed: Box::new(move |state| {
                    if state.position_ms.unwrap_or(0) > change_at.get()
                        && let Some(sound) = changes.borrow_mut().next()
                    {
                        // one after the other, as the receiver does
                        change_at.set(i64::MAX);
                        let player = me.upgrade().unwrap().borrow().clone().unwrap();
                        let (change_at, finish) = (change_at.clone(), finish.clone());
                        spawn_local(async move {
                            match player.set_sound(Some(sound)).await {
                                Ok(()) => {
                                    let now = player.state().position_ms.unwrap_or(0);
                                    change_at.set(now + 1500);
                                }
                                Err(error) => finish(Err(error)),
                            }
                        });
                    }
                    if let Some(id) = state.track_id {
                        let mut order = order.borrow_mut();
                        if order.last() != Some(&id) {
                            order.push(id);
                        }
                    }
                    match state.transport {
                        Transport::Stopped => finish(Ok(())),
                        Transport::Error => finish(Err(Error::new("It broke off."))),
                        _ => {}
                    }
                }),
                ..PlayerOptions::new(mpv.clone(), Rc::new(library))
            })))
        });
        let playing = player.borrow().clone().unwrap();
        let options = LoadOptions {
            sound: first,
            upcoming: Upcoming {
                next: Some(ids[1..].to_vec()),
                playlist: None,
            },
            ..LoadOptions::default()
        };
        playing.load(&ids[0], options).await.unwrap();
        ended.await.unwrap().unwrap();
        assert_eq!(*order.borrow(), ids);
        mpv.close().await;
        let samples = std::fs::read(output).unwrap();
        let (samples, _) = samples.as_chunks::<4>();
        samples.iter().flat_map(|[_, rest @ ..]| *rest).collect()
    }
}

fn track(id: &str, file: &str) -> Track {
    Track {
        id: id.into(),
        title: id.into(),
        path: file.into(),
        ..Track::default()
    }
}

fn lasting(file: &str, ms: i64) -> Track {
    Track {
        duration_ms: Some(ms),
        ..track(file, file)
    }
}

fn sound(replay_gain: bool) -> Sound {
    Sound {
        replay_gain,
        balance: 0.0,
        equalizer: None,
    }
}

/// A sample of 24 bits.
fn sample(data: &[u8], at: usize) -> f64 {
    f64::from(i32::from_le_bytes([0, data[at], data[at + 1], data[at + 2]]) >> 8)
}

/// How far a sample is off at most, from what it was times a factor.
fn off(result: &[u8], music: &[u8], factor: f64) -> f64 {
    assert_eq!(result.len(), music.len());
    (0..music.len())
        .step_by(3)
        .map(|at| (sample(result, at) - sample(music, at) * factor).abs())
        .fold(0.0, f64::max)
}

fn assert_same(result: &[u8], expected: &[u8]) {
    assert_eq!(result.len() / FRAME, expected.len() / FRAME, "frames");
    assert!(result == expected, "every bit the same");
}

fn follow_without_a_gap(rate: usize) {
    with_mpv(async {
        let names = ["/1.wav", "/2.wav", "/3.wav"];
        let files: Files = names
            .into_iter()
            .zip([1, 7, 13])
            .zip(1..)
            .map(|((name, more), seed)| (name, noise(rate, 4 * rate + more, seed)))
            .collect();
        let music: Vec<u8> = files
            .iter()
            .flat_map(|(_, file)| file[HEADER..].to_vec())
            .collect();
        let tracks = names.map(|name| lasting(name, 4000)).to_vec();
        assert_same(&Play::new(files, tracks).played().await, &music);
    });
}

#[test]
fn files_at_44100_hz_follow_without_a_gap_bit_for_bit() {
    follow_without_a_gap(44_100);
}

#[test]
fn files_at_96000_hz_follow_without_a_gap_bit_for_bit() {
    follow_without_a_gap(96_000);
}

#[test]
fn so_do_the_tracks_of_one_file_with_a_cue_sheet() {
    with_mpv(async {
        let file = noise(44_100, 9 * 44_100, 4);
        let music = file[HEADER..].to_vec();
        let part = |id, start, end| Track {
            start: Some(start),
            end,
            ..track(id, "/album.wav")
        };
        let (first, second) = (3.0 + 1.0 / 75.0, 6.0 + 2.0 / 75.0);
        let tracks = vec![
            part("1", 0.0, Some(first)),
            part("2", first, Some(second)),
            part("3", second, None),
        ];
        let play = Play::new(vec![("/album.wav", file)], tracks);
        assert_same(&play.played().await, &music);
    });
}

#[test]
fn shared_another_sample_rate_does_not_open_the_device_anew() {
    with_mpv(async {
        let first = noise(48_000, 4 * 48_000, 5);
        let music = first[HEADER..].to_vec();
        let files = vec![("/1.wav", first), ("/2.wav", noise(96_000, 4 * 96_000, 6))];
        // louder than they may be: left as they are
        let tracks = ["/1.wav", "/2.wav"].map(|file| Track {
            track_gain: Some(1.0),
            ..lasting(file, 4000)
        });
        let result = Play::shared(files, tracks.to_vec(), Vec::new())
            .played()
            .await;
        // the pcm output starts its file anew when it is opened again
        assert!(result[..music.len()] == music, "the first track");
        let frames = result.len() / FRAME;
        assert!(frames.abs_diff(8 * 48_000) < 100, "{frames} frames");
    });
}

const GAINS: [f64; 2] = [-6.0, -12.0];

fn factor(gain: f64) -> f64 {
    10_f64.powf(gain / 20.0)
}

/// Two tracks of 4 seconds, each of another album, with the gains above.
async fn with_gains(seed: u32, sounds: Vec<Sound>) -> (Vec<u8>, [Vec<u8>; 2]) {
    let rate = 48_000;
    let files = [
        noise(rate, 4 * rate + 1, seed),
        noise(rate, 4 * rate + 7, seed + 1),
    ];
    let music = files.clone().map(|file| file[HEADER..].to_vec());
    let names = ["/1.wav", "/2.wav"];
    let tracks = names.into_iter().zip(GAINS).map(|(file, gain)| Track {
        album: Some(file.into()),
        track_gain: Some(gain),
        ..lasting(file, 4000)
    });
    let tracks = tracks.collect();
    let files = names.into_iter().zip(files).collect();
    let result = Play::shared(files, tracks, sounds).played().await;
    let samples = music[0].len() + music[1].len();
    assert_eq!(result.len(), samples, "every sample");
    (result, music)
}

#[test]
fn shared_each_track_has_its_own_replay_gain_from_its_first_sample() {
    with_mpv(async {
        let (result, music) = with_gains(7, Vec::new()).await;
        let (first, second) = result.split_at(music[0].len());
        for (i, part) in [first, second].into_iter().enumerate() {
            let off = off(part, &music[i], factor(GAINS[i]));
            assert!(off < 4.0, "track {} is {off} off", i + 1);
        }
    });
}

fn replay_gain_changes_halfway(before: bool, after: bool) {
    with_mpv(async {
        let (result, music) = with_gains(9, vec![sound(before), sound(after)]).await;
        let parts = result.split_at(music[0].len());
        // how far a second of a track is off with ReplayGain on or not
        let off = |i: usize, second: usize, on: bool| {
            let part = if i == 0 { parts.0 } else { parts.1 };
            let from = second * 48_000 * FRAME;
            let range = from..from + 48_000 * FRAME;
            let factor = if on { factor(GAINS[i]) } else { 1.0 };
            off(&part[range.clone()], &music[i][range], factor)
        };
        assert!(off(0, 0, before) < 4.0, "the start as it was");
        assert!(off(0, 3, after) < 4.0, "the end of the track changed");
        assert!(off(1, 3, after) < 4.0, "and the next one, at its own gain");
    });
}

#[test]
fn shared_replay_gain_goes_off_halfway_without_a_sample_lost() {
    replay_gain_changes_halfway(true, false);
}

#[test]
fn shared_replay_gain_goes_on_halfway_without_a_sample_lost() {
    replay_gain_changes_halfway(false, true);
}

/// A sample of one side, from -1 to 1.
fn side(result: &[u8], frame: usize, side: usize) -> f64 {
    sample(result, frame * FRAME + side * 3) / 2_f64.powi(23)
}

/// The peak of a tone in one second of what was played, left or right.
fn peak(result: &[u8], rate: usize, second: usize, of: usize) -> f64 {
    (second * rate..(second + 1) * rate)
        .map(|i| side(result, i, of).abs())
        .fold(0.0, f64::max)
}

/// The largest bend in the wave, over that of the tone itself.
fn roughest(result: &[u8], rate: usize, hertz: f64, of: usize) -> f64 {
    let at = |i| side(result, i, of);
    let turn = 2.0 * (2.0 * PI * hertz / rate as f64).cos();
    // not where it starts and stops
    (rate / 2..result.len() / FRAME - rate / 2)
        .map(|i| (at(i + 1) - turn * at(i) + at(i - 1)).abs())
        .fold(0.0, f64::max)
}

fn db(value: f64) -> f64 {
    20.0 * value.log10()
}

/// What a band does to a tone, in dB, by the Audio EQ Cookbook.
fn response(band: &Band, hertz: f64, rate: f64) -> f64 {
    let w0 = 2.0 * PI * band.frequency / rate;
    let cos = w0.cos();
    let alpha = w0.sin() / (2.0 * band.q);
    let a = 10_f64.powf(band.gain / 40.0);
    let s = 2.0 * a.sqrt() * alpha;
    let shelf = |c: f64| {
        [
            [
                a * (a + 1.0 - (a - 1.0) * c + s),
                2.0 * a * (a - 1.0 - (a + 1.0) * c),
                a * (a + 1.0 - (a - 1.0) * c - s),
            ],
            [
                a + 1.0 + (a - 1.0) * c + s,
                -2.0 * (a - 1.0 + (a + 1.0) * c),
                a + 1.0 + (a - 1.0) * c - s,
            ],
        ]
    };
    let poles = [1.0 + alpha, -2.0 * cos, 1.0 - alpha];
    let [zeros, poles] = match band.kind {
        BandType::Peak => [
            [1.0 + alpha * a, -2.0 * cos, 1.0 - alpha * a],
            [1.0 + alpha / a, -2.0 * cos, 1.0 - alpha / a],
        ],
        BandType::LowShelf => shelf(cos),
        BandType::HighShelf => shelf(-cos).map(|[x, y, z]| [x, -y, z]),
        BandType::LowPass => [[(1.0 - cos) / 2.0, 1.0 - cos, (1.0 - cos) / 2.0], poles],
        BandType::HighPass => [[(1.0 + cos) / 2.0, -(1.0 + cos), (1.0 + cos) / 2.0], poles],
        BandType::BandPass => [[alpha, 0.0, -alpha], poles],
        BandType::Notch => [[1.0, -2.0 * cos, 1.0], poles],
        BandType::AllPass => [[1.0 - alpha, -2.0 * cos, 1.0 + alpha], poles],
    };
    let w = 2.0 * PI * hertz / rate;
    let size = |row: [f64; 3]| {
        let sum = |wave: fn(f64) -> f64| {
            let parts = row.iter().zip([0.0, 1.0, 2.0]);
            parts.map(|(value, i)| value * wave(i * w)).sum::<f64>()
        };
        sum(f64::cos).hypot(sum(f64::sin))
    };
    db(size(zeros) / size(poles))
}

fn band(kind: BandType, frequency: f64, q: f64, gain: f64) -> Band {
    Band {
        kind,
        frequency,
        q,
        gain,
    }
}

#[test]
fn shared_every_type_of_band_sounds_as_in_the_app_with_preamp_and_balance() {
    with_mpv(async {
        let bands = [
            band(BandType::Peak, 900.0, 1.4, 6.0),
            band(BandType::LowShelf, 800.0, 0.7, -5.0),
            band(BandType::HighShelf, 1300.0, 0.7, 4.0),
            band(BandType::LowPass, 1500.0, 0.8, 0.0),
            band(BandType::HighPass, 700.0, 0.8, 0.0),
            band(BandType::BandPass, 1200.0, 1.1, 0.0),
            band(BandType::Notch, 600.0, 1.2, 0.0),
            band(BandType::AllPass, 1000.0, 1.0, 0.0),
        ];
        let rate = 48_000;
        let file = tones(rate, 3, 1000.0, &[0.25, 0.25]);
        let mut sets: Vec<Vec<Band>> = bands.iter().map(|band| vec![band.clone()]).collect();
        sets.push(bands.to_vec());
        join_all(sets.into_iter().map(async |set| {
            let sound = Sound {
                balance: -0.5,
                equalizer: Some(Equalizer {
                    preamp: -6.0,
                    bands: set.clone(),
                }),
                ..sound(false)
            };
            let track = Track {
                sample_rate: Some(rate as f64),
                ..lasting("/1.wav", 3000)
            };
            let files = vec![("/1.wav", file.clone())];
            let result = Play::shared(files, vec![track], vec![sound]).played().await;
            assert_eq!(result.len(), rate * 3 * FRAME);
            let bands = set.iter().map(|band| response(band, 1000.0, rate as f64));
            let wanted = db(0.25) - 6.0 + bands.sum::<f64>();
            let [left, right] = [0, 1].map(|side| db(peak(&result, rate, 1, side)));
            assert!(
                (left - wanted).abs() < 0.02,
                "{set:?}: {left}, not {wanted}"
            );
            assert!(
                (left - right - 3.0103).abs() < 0.02,
                "{set:?}: the right side"
            );
        }))
        .await;
    });
}

#[test]
fn shared_the_sound_changes_while_it_plays_without_a_click_or_a_sample_lost() {
    with_mpv(async {
        let (rate, seconds) = (48_000, 12);
        let peak_band = |gain| band(BandType::Peak, 200.0, 1.0, gain);
        let shelf = || band(BandType::LowShelf, 100.0, 0.7, 6.0);
        let with = |preamp, bands| Sound {
            equalizer: Some(Equalizer { preamp, bands }),
            ..sound(false)
        };
        let balance = |balance| Sound {
            balance,
            ..sound(false)
        };
        let silence = f64::NEG_INFINITY;
        let cases = [
            (
                "a band, and then the preamp",
                vec![
                    with(-6.0, vec![peak_band(6.0)]),
                    with(-6.0, vec![peak_band(-3.0)]),
                    with(-9.0, vec![peak_band(-3.0)]),
                ],
                [-12.0, -12.0],
            ),
            (
                "the balance",
                vec![balance(0.0), balance(0.5), balance(-1.0)],
                [0.0, silence],
            ),
            (
                "the equalizer on, with another band, and off",
                vec![
                    sound(false),
                    with(-6.0, vec![peak_band(6.0)]),
                    with(-6.0, vec![peak_band(6.0), shelf()]),
                    sound(false),
                ],
                [0.0, 0.0],
            ),
        ];
        let file = tones(rate, seconds, 200.0, &[0.25, 0.25]);
        join_all(cases.into_iter().map(async |(name, sounds, ends)| {
            let track = Track {
                sample_rate: Some(rate as f64),
                ..lasting("/1.wav", seconds as i64 * 1000)
            };
            let play = Play {
                parts: 160,
                ..Play::shared(vec![("/1.wav", file.clone())], vec![track], sounds)
            };
            let result = play.played().await;
            assert_eq!(result.len() / FRAME, rate * seconds, "{name}: every sample");
            for (side, wanted) in ends.into_iter().enumerate() {
                let end = db(peak(&result, rate, seconds - 1, side) / 0.25);
                let right = if wanted == silence {
                    end < -100.0
                } else {
                    (end - wanted).abs() < 0.05
                };
                assert!(right, "{name}: ends at {end} dB, not {wanted}");
                let rough = roughest(&result, rate, 200.0, side);
                assert!(rough < 0.003, "{name}: a jump of {rough}");
            }
        }))
        .await;
    });
}

#[test]
fn shared_a_mono_track_does_not_make_those_after_it_mono() {
    with_mpv(async {
        let rate = 48_000;
        let files = vec![
            ("/1.wav", tones(rate, 3, 440.0, &[0.5])),
            ("/2.wav", tones(rate, 3, 440.0, &[0.5, 0.125])),
        ];
        let tracks = ["/1.wav", "/2.wav"].map(|file| lasting(file, 3000));
        let result = Play::shared(files, tracks.to_vec(), vec![sound(false)])
            .played()
            .await;
        assert_eq!(result.len(), 6 * rate * FRAME);
        assert!((peak(&result, rate, 4, 0) - 0.5).abs() < 0.001);
        assert!((peak(&result, rate, 4, 1) - 0.125).abs() < 0.001);
    });
}

#[test]
fn shared_a_mono_track_with_a_balance_is_as_loud_on_the_near_side_to_its_end() {
    with_mpv(async {
        let rate = 48_000;
        let play = async |balance| {
            let files = vec![
                ("/1.wav", tones(rate, 3, 440.0, &[0.5])),
                ("/2.wav", tones(rate, 3, 440.0, &[0.5, 0.5])),
            ];
            // stereo first: what is written stays stereo
            let tracks = ["/2.wav", "/1.wav"].map(|file| lasting(file, 3000));
            let sound = Sound {
                balance,
                ..sound(false)
            };
            Play::shared(files, tracks.to_vec(), vec![sound])
                .played()
                .await
        };
        let (plain, balanced) = tokio::join!(play(0.0), play(-0.5));
        assert_eq!(balanced.len(), 6 * rate * FRAME);
        let near = peak(&plain, rate, 4, 0);
        assert!((peak(&balanced, rate, 4, 0) - near).abs() < 0.001);
        assert!((peak(&balanced, rate, 4, 1) - near / SQRT_2).abs() < 0.001);
    });
}

#[test]
fn starts_again_with_another_device_and_goes_on() {
    with_mpv(async {
        let target = |device: &str, shared| Target {
            device: device.into(),
            shared,
        };
        let mpv = MpvProcess::new(target("auto", false), &["--ao=null"]);
        let stopped = Rc::new(Cell::new(0));
        let count = stopped.clone();
        mpv.listen(Rc::new(move |signal| {
            if matches!(signal, Signal::Exit) {
                count.set(count.get() + 1);
            }
        }));
        // also when it was still on its way
        let starting = mpv.start();
        let closing = mpv.retarget(target("null", false));
        let (started, ()) = tokio::join!(starting, closing);
        started.unwrap();
        mpv.start().await.unwrap();
        let closing = mpv.retarget(target("null", true));
        mpv.start().await.unwrap();
        closing.await;
        let device = mpv.command(vec![json!("get_property"), json!("audio-device")], None);
        assert_eq!(device.await.unwrap(), json!("null"));
        assert_eq!(stopped.get(), 0, "it did not stop by itself");
        drop(mpv.command(vec![json!("quit")], None));
        while stopped.get() == 0 {
            pause(10).await;
        }
        mpv.close().await;
    });
}
