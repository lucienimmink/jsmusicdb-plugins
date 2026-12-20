/**
 * Where to start drawing, so that a steady tone stands still: where the wave
 * comes up through zero before its biggest hill. It looks in the first `range`
 * samples; without such a place it is the first one.
 */
export const triggerAt = (samples, range) => {
  let best = 0;
  let biggest = 0;
  let start = -1;
  let hill = 0;
  for (let at = 1; at < samples.length; at++) {
    if (samples[at] <= 0) {
      if (start >= 0 && hill > biggest) {
        biggest = hill;
        best = start;
      }
      start = -1;
      if (at >= range) break;
    } else {
      if (samples[at - 1] <= 0 && at < range) {
        start = at;
        hill = 0;
      }
      hill += samples[at];
    }
  }
  return best;
};
