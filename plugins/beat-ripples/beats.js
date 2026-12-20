/** Where the bass is, in Hz. */
const FROM = 40;
const TO = 150;

/** How much bass there is: the power in it, where 1 is a full scale tone. */
export const bassPower = (frequencies, sampleRate) => {
  const hertz = sampleRate / 2 / frequencies.length;
  let power = 0;
  for (let at = Math.ceil(FROM / hertz); at * hertz <= TO; at++) {
    power += 10 ** (frequencies[at] / 10);
  }
  return power;
};

/** Less bass than this is no beat. */
const FLOOR = 1e-5;
/** A beat has this many times the usual bass, and comes up this fast. */
const ABOVE_USUAL = 1.6;
const RISE = 1.15;
/** What is usual follows the bass in about this long, in ms. */
const USUAL_MS = 1000;
/** After a pause or a hidden page, go on as if it was no longer than this. */
const MAX_ELAPSED_MS = 50;
/** Beats are at least this far apart, in ms. */
const APART_MS = 240;

/**
 * Finds the beats: gives a function to call for each frame with the power of
 * the bass and the time in ms. It returns how strong the beat that starts
 * there is, from 0.3 to 1, or 0 when there is none.
 */
export const beatFinder = () => {
  let usual = 0;
  let previous = 0;
  let calledAt;
  let beatAt = -Infinity;
  return (power, now) => {
    const beat =
      power > FLOOR &&
      power > usual * ABOVE_USUAL &&
      power > previous * RISE &&
      now - beatAt >= APART_MS;
    const strength = beat ? Math.min(Math.max(power / usual / 4, 0.3), 1) : 0;
    if (beat) beatAt = now;
    const elapsed = Math.min(now - (calledAt ?? now), MAX_ELAPSED_MS);
    usual += (power - usual) * (1 - Math.exp(-elapsed / USUAL_MS));
    previous = power;
    calledAt = now;
    return strength;
  };
};
