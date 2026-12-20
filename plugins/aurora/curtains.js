import { bandLevel } from './bands.js';

/** The bands (one per octave, from 20 Hz) of the bass, middle and treble. */
const PARTS = [
  [1, 4],
  [4, 7],
  [7, 10],
];

/** How loud the bass, the middle and the treble are, from 0 to 1. */
export const partLevels = (frequencies, octaves) =>
  PARTS.map(([from, to]) => {
    const part = octaves.slice(from, to);
    const sum = part.reduce(
      (sum, band) => sum + bandLevel(frequencies, band),
      0,
    );
    return sum / part.length;
  });

/** Slow to light up and slower to fade, in ms: this is no meter. */
const ATTACK_MS = 180;
const RELEASE_MS = 900;

/** A level after `elapsed` ms, on its way to `target`; at rest it is 0. */
export const follow = (level, target, elapsed) => {
  const time = target > level ? ATTACK_MS : RELEASE_MS;
  const next = target + (level - target) * Math.exp(-elapsed / time);
  return next < 0.005 ? 0 : next;
};

/**
 * Curtain `i` at `x`, from 0 to 1 across the window: where its lower edge is
 * (`bottom`) and how high it is (`height`), as parts of the window's height,
 * and how bright, from 0 to 1. `phase` moves it along.
 */
export const curtainAt = (i, x, phase, [bass, middle, treble]) => {
  const level = [bass, middle, treble][i];
  const sway = 0.05 + 0.09 * bass;
  const bottom =
    0.8 -
    i * 0.14 +
    sway * Math.sin(x * (5 + i) + phase * (0.7 + 0.2 * i) + i * 2) +
    0.03 * Math.sin(x * 13 - phase * 1.1 + i);
  const height =
    (0.3 + 0.45 * level) * (0.8 + 0.2 * Math.sin(x * 9 + phase * 0.9 + i * 3));
  const folds = Math.sin(x * 23 + phase * 1.3 + i * 4);
  const rays = Math.sin(x * 71 - phase * 2.3 + i) * (0.25 + 0.75 * treble);
  const brightness = (0.15 + 0.75 * level) * (0.7 + 0.18 * folds + 0.12 * rays);
  return { bottom, height, brightness };
};
