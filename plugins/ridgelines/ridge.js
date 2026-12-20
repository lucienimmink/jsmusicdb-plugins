/**
 * The height of a ridge at each band, from 0 to 1. Squared, so that the peaks
 * stand out, and flat towards the last band, at the edge of the window.
 */
export const ridge = levels =>
  Float32Array.from(levels, (level, i) => {
    const left = 1 - i / (levels.length - 1);
    return level ** 2 * Math.min(left * 4, 1);
  });
