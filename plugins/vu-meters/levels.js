/** The loudness (RMS, in dB below full scale) that reads as 0 VU. */
const REFERENCE_DB = -10;
/** The end of the scale, in VU. */
const MAX_VU = 3;
/** The needle goes a little past the end of the scale, against its stop. */
const STOP = 1.04;
/** A VU meter gets to 99% of a change in 300 ms, up and down alike. */
const TIME_CONSTANT_MS = 300 / Math.log(100);

/**
 * Where a level in VU is on the scale: 0 is at rest, 1 is +3 VU. The scale
 * follows the voltage, which is why it is tighter at the low end.
 */
export const vuPosition = vu => 10 ** ((vu - MAX_VU) / 20);

/** Where the needle goes to for this sound. */
export const needleTarget = samples => {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const db = 10 * Math.log10(sum / samples.length);
  return Math.min(vuPosition(db - REFERENCE_DB), STOP);
};

/** Where the needle is, `elapsed` ms on its way from `from` to `to`. */
export const needlePosition = (from, to, elapsed) =>
  to + (from - to) * Math.exp(-elapsed / TIME_CONSTANT_MS);
