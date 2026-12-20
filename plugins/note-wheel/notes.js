export const NOTES = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');

/** Where to listen, in Hz: below it notes run together, above is overtones. */
const FROM = 100;
const TO = 2100;
/** Peaks count down to this far below the loudest, in dB. */
const REACH_DB = 35;
/** When the loudest peak is this loud the wheel starts to light up, in dB, and
 *  over how many dB it gets to full. */
const QUIET_DB = -75;
const RANGE_DB = 25;

/** The note of a frequency, as a place in NOTES, with A at 440 Hz. */
export const noteOf = hertz =>
  (((Math.round(12 * Math.log2(hertz / 440)) + 9) % 12) + 12) % 12;

/**
 * How much each of the twelve notes sounds, from 0 to 1, in all octaves
 * together. Only peaks in `frequencies` count: what is between them is noise.
 */
export const noteLevels = (frequencies, sampleRate) => {
  const hertz = sampleRate / 2 / frequencies.length;
  const levels = new Array(12).fill(0);
  const peaks = [];
  let loudest = -Infinity;
  for (let at = Math.ceil(FROM / hertz); at * hertz <= TO; at++) {
    const db = frequencies[at];
    const before = frequencies[at - 1];
    const after = frequencies[at + 1];
    // also skips silence, and what is beyond the array
    if (!(db > QUIET_DB && db > before && db >= after)) continue;
    // the top of the peak is between two frequencies
    const bend = before - 2 * db + after;
    const offset = Number.isFinite(bend) ? (before - after) / (2 * bend) : 0;
    peaks.push({ db, note: noteOf((at + offset) * hertz) });
    loudest = Math.max(loudest, db);
  }
  if (!peaks.length) return levels;
  for (const { db, note } of peaks) {
    if (db > loudest - REACH_DB) levels[note] += 10 ** ((db - loudest) / 20);
  }
  const most = Math.max(...levels);
  const loudness = Math.min((loudest - QUIET_DB) / RANGE_DB, 1);
  return levels.map(level => (level / most) * loudness);
};

/** How long a note takes to light up and to fade, in ms. */
const ATTACK_MS = 50;
const RELEASE_MS = 250;

/** A level after `elapsed` ms, on its way to `target`. */
export const follow = (level, target, elapsed) => {
  const time = target > level ? ATTACK_MS : RELEASE_MS;
  return target + (level - target) * Math.exp(-elapsed / time);
};
