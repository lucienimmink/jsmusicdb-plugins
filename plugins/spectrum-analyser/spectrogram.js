import { bandLevel, bandRanges } from './bands.js';
import { styles } from './styles.js';

/** Short enough to tell beats apart, long enough to tell bass notes apart. */
const FFT_SIZE = 4096;
const BANDS_PER_OCTAVE = 24;

/** How much sound there is on each side, and how long one column of it is. */
const HISTORY_MS = 8000;
const COLUMN_MS = 1000 / 60;
/** After a pause or a hidden page, go on as if it was no longer than this. */
const MAX_ELAPSED_MS = 50;

/**
 * Draws what played in the last seconds in `container`: the left channel goes
 * from the art to the left, the right channel to the right.
 *
 * Each channel has a canvas with a row for every band and a column for every
 * moment, the newest first. CSS (styles.js) stretches it to its place and
 * mirrors the left one, so another size keeps the history.
 */
export function show(host, container, visualizer) {
  const element = document.createElement('div');
  element.className = 'spectrogram';
  const bands = bandRanges(BANDS_PER_OCTAVE, visualizer.sampleRate, FFT_SIZE);
  const channels = ['left', 'right'].map(channel => {
    const canvas = document.createElement('canvas');
    canvas.className = channel;
    canvas.width = Math.round(HISTORY_MS / COLUMN_MS);
    canvas.height = bands.length;
    element.append(canvas);
    return {
      canvas,
      context: canvas.getContext('2d'),
      analyser: visualizer.analyser({
        channel,
        fftSize: FFT_SIZE,
        smoothing: 0,
      }),
    };
  });
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(element);

  let drawnAt = -Infinity;
  // the time that passed and is not in a column yet; below 0 when ahead
  let due = 0;

  visualizer.animate({
    style() {
      const { color } = getComputedStyle(element);
      for (const { canvas, context } of channels) {
        context.fillStyle = color;
        // the history takes over the colour too, and stays as solid as it was
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'source-in';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
    },
    draw(now) {
      // paused: what was drawn stays
      if (host.player.state !== 'playing') return false;
      due += Math.min(now - drawnAt, MAX_ELAPSED_MS);
      drawnAt = now;
      const columns = Math.round(due / COLUMN_MS);
      if (columns < 1) return true;
      due -= columns * COLUMN_MS;
      for (const { canvas, context, analyser } of channels) {
        // `copy` also clears what the moved drawing leaves empty
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'copy';
        context.drawImage(canvas, columns, 0);
        context.globalCompositeOperation = 'source-over';
        const frequencies = analyser.frequencies();
        bands.forEach((band, i) => {
          const level = bandLevel(frequencies, band);
          if (level <= 0) return;
          // squared, so that what is loud stands out
          context.globalAlpha = level ** 2;
          context.fillRect(0, canvas.height - 1 - i, columns, 1);
        });
      }
      return true;
    },
  });
}
