/**
 * The tape, in the units of a reel's drawing (reels.js). All of it follows
 * from where the track is, so that seeking winds the tape.
 */

/** How far from the middle the tape is on an empty and on a full reel. */
export const EMPTY = 30;
export const FULL = 80;
/** How much tape goes by in a second. */
const SPEED = 45;

const AREA = FULL ** 2 - EMPTY ** 2;
const DEGREES = 180 / Math.PI;

/**
 * Each reel at `time` in a track of `duration`, both in seconds: the `radius`
 * of its tape and how far it has turned, in degrees. A reel turns faster the
 * less tape it has.
 */
export const reelsAt = (time, duration) => {
  const played = duration > 0 ? Math.min(Math.max(time / duration, 0), 1) : 0;
  const supply = Math.sqrt(FULL ** 2 - AREA * played);
  const takeUp = Math.sqrt(EMPTY ** 2 + AREA * played);
  // SPEED / radius, added up from the start of the track
  const turned = radii =>
    ((2 * SPEED * Math.max(duration, 0) * radii) / AREA) * DEGREES;
  return {
    supply: { radius: supply, turned: turned(FULL - supply) },
    takeUp: { radius: takeUp, turned: turned(takeUp - EMPTY) },
  };
};

/**
 * Where a tape from (x, y) touches a reel about (0, 0) with tape up to
 * `radius`, on its left side when (x, y) is below it.
 */
export const touches = (x, y, radius) => {
  const distance = Math.hypot(x, y);
  const angle = Math.atan2(y, x) + Math.acos(radius / distance);
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
};
