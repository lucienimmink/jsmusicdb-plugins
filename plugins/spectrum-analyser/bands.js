/** The quietest and loudest level that shows, in dB. */
const MIN_DB = -85;
const MAX_DB = -20.5;
/** The bands start here, in Hz, and go up this many octaves (to 20480 Hz). */
const MIN_FREQUENCY = 20;
const OCTAVES = 10;

/**
 * Divides the spectrum in bands that are equally wide to the ear. Each is
 * `{ from, to }`, in (fractional) places in what an analyser's frequencies()
 * gives.
 */
export const bandRanges = (bandsPerOctave, sampleRate, fftSize) => {
  const place = band =>
    (MIN_FREQUENCY * 2 ** (band / bandsPerOctave) * fftSize) / sampleRate;
  return Array.from({ length: OCTAVES * bandsPerOctave }, (_, band) => ({
    from: place(band),
    to: place(band + 1),
  }));
};

/**
 * The loudest point of a band, from 0 to 1. The lowest bands are narrower
 * than the distance between two frequencies, so their edges are interpolated.
 * Silence is -Infinity dB, and what is above the sample rate's reach is not
 * in `frequencies`: both give 0.
 */
export const bandLevel = (frequencies, { from, to }) => {
  let max = MIN_DB;
  const take = db => {
    // also false for NaN and undefined
    if (db > max) max = db;
  };
  for (const edge of [from, to]) {
    const at = Math.floor(edge);
    const low = frequencies[at];
    take(low + (frequencies[at + 1] - low) * (edge - at));
  }
  for (let at = Math.ceil(from); at <= to; at++) take(frequencies[at]);
  return Math.min((max - MIN_DB) / (MAX_DB - MIN_DB), 1);
};
