//! How a track sounds on a shared device, as mpv's filters.

use std::f64::consts::PI;

use serde::Deserialize;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BandType {
    Peak,
    LowShelf,
    HighShelf,
    LowPass,
    HighPass,
    BandPass,
    Notch,
    AllPass,
}

impl BandType {
    fn filter(self) -> &'static str {
        match self {
            Self::Peak => "equalizer",
            Self::LowShelf => "lowshelf",
            Self::HighShelf => "highshelf",
            Self::LowPass => "lowpass",
            Self::HighPass => "highpass",
            Self::BandPass => "bandpass",
            Self::Notch => "bandreject",
            Self::AllPass => "allpass",
        }
    }

    fn uses_gain(self) -> bool {
        matches!(self, Self::Peak | Self::LowShelf | Self::HighShelf)
    }
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Band {
    #[serde(rename = "type")]
    pub kind: BandType,
    /// In Hz.
    pub frequency: f64,
    pub q: f64,
    /// In dB, for a peak and the shelves.
    #[serde(default)]
    pub gain: f64,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Equalizer {
    /// In dB.
    pub preamp: f64,
    pub bands: Vec<Band>,
}

/// How the app that controls the player has its sound; a shared device only.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sound {
    #[serde(default = "on")]
    pub replay_gain: bool,
    /// From -1, left, to 1, right.
    #[serde(default)]
    pub balance: f64,
    /// Left out when it is off.
    pub equalizer: Option<Equalizer>,
}

fn on() -> bool {
    true
}

impl Sound {
    /// Whether all of it is within the limits: a wrong number here is loud.
    pub fn is_in_range(&self) -> bool {
        (-1.0..=1.0).contains(&self.balance)
            && self.equalizer.as_ref().is_none_or(|eq| {
                (-30.0..=0.0).contains(&eq.preamp)
                    && eq.bands.len() <= 31
                    && eq.bands.iter().all(|band| {
                        (10.0..=24_000.0).contains(&band.frequency)
                            && (0.1..=30.0).contains(&band.q)
                            && (-30.0..=30.0).contains(&band.gain)
                    })
            })
    }
}

/// What one track plays with.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Settings {
    /// In dB: ReplayGain and the preamp together.
    pub gain: f64,
    pub balance: f64,
    pub bands: Vec<Band>,
}

impl Settings {
    /// To silence, before the equalizer is made anew, and from it after that.
    pub fn silent(&self) -> Self {
        Self {
            gain: SILENCE,
            ..self.clone()
        }
    }
}

/// In dB: where the sound fades to when the filters are made anew.
const SILENCE: f64 = -90.0;

/// The same types of band: their values can change while they play.
pub fn same_bands(a: &[Band], b: &[Band]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.kind == b.kind)
}

/// One format, whatever the gain does: with another one mpv makes the equalizer
/// after it anew, without the values it got by command.
const FORMAT: &str = "aformat=sample_fmts=dblp";

/// With an equalizer it is there at 0 dB too, for that same reason.
fn volume(Settings { gain, bands, .. }: &Settings) -> String {
    if *gain == 0.0 && bands.is_empty() {
        return String::new();
    }
    format!("@gain:lavfi=[volume={gain:.2}dB,{FORMAT}]")
}

/// From 0 to 1 in 50 ms, as a jump gives a click. `t` goes on from wherever the
/// track is: ld(0) keeps where the fade began. It is no number yet when mpv
/// makes the filter.
const FADE: &str = "st(0,if(ld(1),ld(0),t));st(1,not(isnan(t)));\
                    st(2,if(ld(1),clip((t-ld(0))/0.05,0,1),0));";

fn factor(gain: f64) -> f64 {
    10_f64.powf(gain / 20.0)
}

/// In a straight line, for every sample: steps would be heard on their own.
fn volume_fade(from: f64, to: f64) -> String {
    let (from, to) = (factor(from), factor(to));
    format!(
        "@gain:lavfi=[aeval='{FADE}val(ch)*({from:.8}+({:.8})*ld(2))':c=same,{FORMAT}]",
        to - from
    )
}

/// The far side is turned down and the near one stays, as in the app.
fn sides(balance: f64) -> [f64; 2] {
    let far = (balance.abs() * PI / 2.0).cos();
    [
        if balance > 0.0 { far } else { 1.0 },
        if balance < 0.0 { far } else { 1.0 },
    ]
}

/// Mono goes to both sides, as mpv does it; more channels become two. That is
/// aformat's work: aeval loses the end of a track in mpv 0.37 when it has to
/// give another number of channels than `same`.
fn balanced(from: f64, to: f64) -> String {
    if from == 0.0 && to == 0.0 {
        return String::new();
    }
    let (starts, ends) = (sides(from), sides(to));
    let [left, right] = [0, 1].map(|i| {
        let (start, end) = (starts[i], ends[i]);
        if start == end {
            format!("{end:.6}")
        } else {
            format!("({start:.6}+({:.6})*ld(2))", end - start)
        }
    });
    let fade = if from == to { "" } else { FADE };
    format!(
        "@balance:lavfi=[aformat=channel_layouts=stereo,\
         aeval='{fade}val(0)*{left}|{fade}val(1)*{right}':c=same]"
    )
}

/// A frequency from half the sample rate on is an error to the filters.
fn frequency(band: &Band, rate: Option<f64>) -> String {
    format!("{:.3}", band.frequency.min(rate.unwrap_or(44_100.0) * 0.49))
}

/// The equalizer, with numbers for names: a command changes one band.
pub fn equalizer(bands: &[Band], rate: Option<f64>) -> String {
    if bands.is_empty() {
        return String::new();
    }
    let bands: Vec<String> = bands
        .iter()
        .enumerate()
        .map(|(i, band)| {
            let gain = if band.kind.uses_gain() {
                format!(":g={}", band.gain)
            } else {
                String::new()
            };
            format!(
                "{}@b{i}=f={}:t=q:w={}{gain}:r=f64",
                band.kind.filter(),
                frequency(band, rate),
                band.q
            )
        })
        .collect();
    format!("@eq:lavfi=[{}]", bands.join(","))
}

/// mpv's commands to give the bands of `equalizer()` other values.
pub fn band_commands(from: &[Band], to: &[Band], rate: Option<f64>) -> Vec<[String; 5]> {
    let mut commands = Vec::new();
    for (i, (before, band)) in from.iter().zip(to).enumerate() {
        let mut set = |name: &str, was: String, is: String| {
            if was != is {
                let filter = format!("{}@b{i}", band.kind.filter());
                commands.push(["af-command".into(), "eq".into(), name.into(), is, filter]);
            }
        };
        set("f", frequency(before, rate), frequency(band, rate));
        set("w", before.q.to_string(), band.q.to_string());
        if band.kind.uses_gain() {
            set("g", before.gain.to_string(), band.gain.to_string());
        }
    }
    commands
}

fn join(filters: [String; 3]) -> String {
    filters
        .into_iter()
        .filter(|filter| !filter.is_empty())
        .collect::<Vec<_>>()
        .join(",")
}

/// The filters for these settings; none when they change nothing.
pub fn filters(settings: &Settings, rate: Option<f64>) -> String {
    join([
        volume(settings),
        equalizer(&settings.bands, rate),
        balanced(settings.balance, settings.balance),
    ])
}

/// The same, going from the gain and the balance of `from`. `eq` is the
/// equalizer as it was made: mpv keeps a filter that is the same as before,
/// with the sound that is in it.
pub fn fading(from: &Settings, to: &Settings, eq: &str) -> String {
    join([
        if from.gain == to.gain {
            volume(to)
        } else {
            volume_fade(from.gain, to.gain)
        },
        eq.to_owned(),
        balanced(from.balance, to.balance),
    ])
}
