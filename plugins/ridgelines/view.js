import { bandLevel, bandRanges } from './bands.js';
import { ridge } from './ridge.js';
import { styles } from './styles.js';

const FFT_SIZE = 4096;
const BANDS_PER_OCTAVE = 6;
/** The lowest octave, to 40 Hz, is left out: it would be a dip in the middle. */
const SKIPPED = BANDS_PER_OCTAVE;
/** How many lines there are, and how long one is the newest, in ms. */
const LINES = 32;
const LINE_MS = 150;
/** After a hidden page, go on as if it was no longer than this. */
const MAX_ELAPSED_MS = 50;
/** How high the highest peak is, in distances between lines. */
const PEAK = 7;

/**
 * Draws the last seconds in `container`, as lines that move away: the newest
 * in front, at the bottom. From the middle, or the sides of the art, the left
 * channel goes to the left and the right one to the right, low notes first.
 */
export function show(host, container, visualizer) {
  const canvas = document.createElement('canvas');
  const art = document.createElement('div');
  art.className = 'art';
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(canvas, art);

  const context = canvas.getContext('2d');
  const { sampleRate } = visualizer;
  const bands = bandRanges(BANDS_PER_OCTAVE, sampleRate, FFT_SIZE).slice(
    SKIPPED,
  );
  const analysers = ['left', 'right'].map(channel =>
    visualizer.analyser({ channel, fftSize: FFT_SIZE, smoothing: 0.6 }),
  );
  const flat = new Float32Array(bands.length);
  /** The newest first, each with a ridge for the left and the right. */
  const lines = Array.from({ length: LINES }, () => [flat, flat]);
  let drawnAt = -Infinity;
  /** How far the lines are on their way to the place of the next, 0 to 1. */
  let moved = 0;
  let artWidth = 0;

  const advance = now => {
    moved += Math.min(now - drawnAt, MAX_ELAPSED_MS) / LINE_MS;
    drawnAt = now;
    if (moved >= 1) {
      moved -= 1;
      lines.pop();
      lines.unshift(lines[0]);
    }
    // the one in front is live, until the next takes its place
    lines[0] = analysers.map(analyser => {
      const frequencies = analyser.frequencies();
      return ridge(bands.map(band => bandLevel(frequencies, band)));
    });
  };

  const drawLine = ([left, right], y, unit) => {
    const { width } = canvas;
    const side = (width - artWidth) / 2;
    const step = side / (bands.length - 1);
    const last = bands.length - 1;
    // halfway between the points, for a smooth line
    const to = (x, height, beforeX, before) =>
      context.quadraticCurveTo(
        beforeX,
        y - before * unit,
        (beforeX + x) / 2,
        y - ((before + height) / 2) * unit,
      );
    context.beginPath();
    context.moveTo(0, y);
    for (let i = last - 1; i >= 0; i--) {
      to(side - i * step, left[i], side - (i + 1) * step, left[i + 1]);
    }
    const start = side + artWidth;
    context.lineTo(side, y - left[0] * unit);
    context.lineTo(start, y - right[0] * unit);
    for (let i = 1; i <= last; i++) {
      to(start + i * step, right[i], start + (i - 1) * step, right[i - 1]);
    }
    context.lineTo(width, y);
  };

  visualizer.animate({
    style() {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      // setting the size clears the canvas
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      artWidth = art.clientWidth * devicePixelRatio;
      context.strokeStyle = getComputedStyle(canvas).color;
      context.lineWidth = 1.5 * devicePixelRatio;
    },
    draw(now) {
      const playing = host.player.state === 'playing';
      if (playing) advance(now);
      const { width, height } = canvas;
      context.clearRect(0, 0, width, height);
      const gap = height / (LINES + PEAK);
      for (let i = LINES - 1; i >= 0; i--) {
        // the first line stays in front while the others move away
        const place = i ? i - 1 + moved : 0;
        const y = height - (place + 1) * gap;
        drawLine(lines[i], y, PEAK * gap);
        // a line hides those behind it, but not the page
        context.globalCompositeOperation = 'destination-out';
        context.globalAlpha = 1;
        context.fill();
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = Math.min((LINES - 1 - place) / 12, 1) * 0.9;
        context.stroke();
      }
      return playing;
    },
  });
}
