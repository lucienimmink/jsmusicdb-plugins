/**
 * Runs in the page from its start, for scripts/screenshots.mjs, so that a
 * screenshot taken again comes out the same:
 *
 * - The sound the visualizers analyse is made up here, from the time on a
 *   clock of its own: a song at 120 beats a minute, with a kick drum, a bass
 *   line, chords, a tune and a hi-hat, a little different on the left and the
 *   right. The music that plays is not heard by them.
 * - The animation frames can be held back and handed out one by one at a
 *   steady 60 a second, while that clock moves on with them: a visualizer
 *   then draws the same frames, from the same sound, every time.
 * - While the frames of an animation are handed out, the track's time moves on
 *   with them, for what turns with it, such as tape reels; the track itself
 *   stands still.
 * - Audio runs at 48 kHz, whatever the sound card's rate, so the frequencies
 *   fall in the same places on every computer.
 *
 * Puppeteer passes the function to the page as text: it uses nothing from
 * outside it.
 */
export function replayable() {
  const SAMPLE_RATE = 48000;
  const FRAME_MS = 1000 / 60;
  /** Where the clock starts, in ms: far from 0, as a real clock would be. */
  const START_MS = 100000;

  // --- 48 kHz -----------------------------------------------------------------

  const NativeContext = window.AudioContext;
  window.AudioContext = class extends NativeContext {
    constructor(options = {}) {
      super({ ...options, sampleRate: SAMPLE_RATE });
    }
  };

  // --- which channel an analyser hears ------------------------------------------

  /** Analysers behind a channel splitter: the output they hang on, 0 or 1. */
  const channels = new WeakMap();
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destination, output = 0, ...rest) {
    if (
      destination instanceof AnalyserNode &&
      this instanceof ChannelSplitterNode
    ) {
      channels.set(destination, output);
    }
    return connect.call(this, destination, output, ...rest);
  };

  // --- the clock -------------------------------------------------------------------

  const requestFrame = window.requestAnimationFrame.bind(window);
  const cancelFrame = window.cancelAnimationFrame.bind(window);
  let held = false;
  let now = START_MS;
  /** Seconds the track has moved on in the frames of an animation. */
  let played = 0;
  let nextId = 1;
  const waiting = new Map();

  window.requestAnimationFrame = callback => {
    if (!held) return requestFrame(callback);
    // negative, so they never mix with the browser's own
    const id = -nextId++;
    waiting.set(id, callback);
    return id;
  };
  window.cancelAnimationFrame = id =>
    id < 0 ? waiting.delete(id) : cancelFrame(id);

  window.screenshotClock = {
    /** Holds the frames back, and sets the clock and the song to their start. */
    hold() {
      held = true;
      now = START_MS;
      played = 0;
      waiting.clear();
    },
    /**
     * Hands out `frames` frames, one after the other; with `playing`, the
     * track's time moves on with them.
     */
    async step(frames, playing = false) {
      for (let frame = 0; frame < frames; frame++) {
        now += FRAME_MS;
        if (playing) played += FRAME_MS / 1000;
        const due = [...waiting.values()];
        waiting.clear();
        for (const callback of due) callback(now);
        // what the frame started, such as observers and promises, runs too
        await new Promise(done => setTimeout(done));
      }
    },
    /** Lets the browser hand out frames again. */
    release() {
      held = false;
      played = 0;
      const due = [...waiting.values()];
      waiting.clear();
      for (const callback of due) requestFrame(callback);
    },
  };

  // the time media elements give: their own, plus what the animation played
  const mediaTime = Object.getOwnPropertyDescriptor(
    HTMLMediaElement.prototype,
    'currentTime',
  );
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
    ...mediaTime,
    get() {
      return mediaTime.get.call(this) + played;
    },
  });

  /** Seconds into the song: where the clock is, or a moment that stays. */
  const songTime = () => (held ? (now - START_MS) / 1000 : 0.1);

  // --- the song ------------------------------------------------------------------------

  const BEAT = 0.5;
  const note = semitones => 440 * 2 ** (semitones / 12);
  // A minor: Am, F, C, G, a chord every four beats, from A4 down
  const CHORDS = [
    [-12, -9, -5],
    [-16, -12, -9],
    [-9, -5, -2],
    [-14, -10, -7],
  ];
  const BASS = [-36, -36, -33, -31, -29, -29, -31, -33];
  const TUNE = [0, 3, 5, 7, 10, 7, 5, 3, 0, -2, 0, 3, 7, 5, 3, -2];

  /**
   * What sounds at `time`, for `channel` (0 left, 1 right, else both): a list
   * of [frequency, amplitude], and how loud the hi-hat's noise is.
   */
  const sounds = (time, channel) => {
    const side = (left, right) =>
      channel === 0 ? left : channel === 1 ? right : (left + right) / 2;
    const beat = Math.floor(time / BEAT);
    const inBeat = time - beat * BEAT;
    const partials = [];
    // the kick drum: a low thump that falls away fast
    const kick = Math.exp(-9 * inBeat);
    partials.push([50 + 30 * Math.exp(-30 * inBeat), 0.7 * kick]);
    partials.push([100, 0.15 * kick]);
    // the bass line
    const bass = 0.3 * Math.exp(-2 * inBeat);
    const bassNote = note(BASS[beat % BASS.length]);
    partials.push([bassNote, bass], [2 * bassNote, bass / 3]);
    // the chords, with their overtones, spread over left and right
    const chord = CHORDS[Math.floor(beat / 4) % CHORDS.length];
    chord.forEach((semitones, i) => {
      const loud = 0.09 * side(i % 2 ? 0.6 : 1, i % 2 ? 1 : 0.6);
      for (let overtone = 1; overtone <= 3; overtone++) {
        partials.push([overtone * note(semitones), loud / overtone]);
      }
    });
    // the tune, two notes a beat, more on the right
    const step = Math.floor(time / (BEAT / 2));
    const tune = 0.12 * Math.exp(-5 * (time - (step * BEAT) / 2));
    const tuneNote = note(12 + TUNE[step % TUNE.length]);
    partials.push(
      [tuneNote, tune * side(0.5, 1)],
      [2 * tuneNote, (tune / 3) * side(0.5, 1)],
    );
    // the hi-hat, between the beats
    const offBeat = inBeat - BEAT / 2;
    const hat = offBeat >= 0 ? 0.08 * Math.exp(-35 * offBeat) : 0;
    return { partials, hat: hat * side(0.7, 1) };
  };

  /** A number from -1 to 1 that is the same for the same `n`. */
  const noise = n => {
    let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    x ^= x >>> 16;
    return (x >>> 0) / 2147483648 - 1;
  };

  // --- what the analysers read ---------------------------------------------------------

  const channelOf = node => channels.get(node) ?? 'both';
  const rateOf = node => node.context.sampleRate;

  const samples = (node, out) => {
    const rate = rateOf(node);
    const time = songTime();
    const { partials, hat } = sounds(time, channelOf(node));
    const length = out.length;
    for (let i = 0; i < length; i++) {
      const t = time - (length - 1 - i) / rate;
      let value = 0;
      for (const [frequency, amplitude] of partials) {
        value += amplitude * Math.sin(2 * Math.PI * frequency * t);
      }
      out[i] = value + hat * noise(Math.round(t * rate));
    }
    return out;
  };

  /** The level of each bin, smoothed as an analyser does, per analyser. */
  const smoothed = new WeakMap();
  const levels = node => {
    const rate = rateOf(node);
    const bins = node.frequencyBinCount;
    const width = rate / node.fftSize;
    const { partials, hat } = sounds(songTime(), channelOf(node));
    let previous = smoothed.get(node);
    if (previous?.length !== bins) previous = new Float32Array(bins);
    const next = new Float32Array(bins);
    const spread = 1.5 * width;
    for (let bin = 0; bin < bins; bin++) {
      const frequency = bin * width;
      // a faint hiss under everything, softer higher up
      let level = 0.0004 / Math.sqrt(1 + frequency / 1000);
      for (const [at, amplitude] of partials) {
        const off = (frequency - at) / spread;
        if (Math.abs(off) < 4) level += (amplitude / 2) * Math.exp(-off * off);
      }
      if (frequency > 6000 && frequency < 14000) {
        level += hat * 0.06 * (1 + 0.5 * noise(bin));
      }
      next[bin] =
        node.smoothingTimeConstant * previous[bin] +
        (1 - node.smoothingTimeConstant) * level;
    }
    smoothed.set(node, next);
    return next;
  };
  const decibels = level => 20 * Math.log10(Math.max(level, 1e-7));

  const analyser = AnalyserNode.prototype;
  analyser.getFloatTimeDomainData = function (out) {
    samples(this, out);
  };
  analyser.getByteTimeDomainData = function (out) {
    const values = samples(this, new Float32Array(out.length));
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.max(0, Math.min(255, Math.round(128 * (1 + values[i]))));
    }
  };
  analyser.getFloatFrequencyData = function (out) {
    const values = levels(this);
    for (let i = 0; i < out.length; i++) out[i] = decibels(values[i]);
  };
  analyser.getByteFrequencyData = function (out) {
    const values = levels(this);
    const range = this.maxDecibels - this.minDecibels;
    for (let i = 0; i < out.length; i++) {
      const scaled = (255 * (decibels(values[i]) - this.minDecibels)) / range;
      out[i] = Math.max(0, Math.min(255, Math.round(scaled)));
    }
  };
}
