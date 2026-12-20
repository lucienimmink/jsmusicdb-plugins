/** How long a peak stays up, in ms, and how fast it then falls, per s². */
const HOLD_MS = 500;
const GRAVITY = 2;

/**
 * Where a peak is now: it rises with the level, hangs, and then falls. A peak
 * is `{ level, since }`: how high it got, from 0 to 1, and when, in ms.
 */
export const peakHeight = ({ level, since }, now) => {
  const falling = Math.max(now - since - HOLD_MS, 0) / 1000;
  return Math.max(level - (GRAVITY * falling ** 2) / 2, 0);
};
