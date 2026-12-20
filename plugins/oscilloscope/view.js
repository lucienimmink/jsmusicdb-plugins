import { styles } from './styles.js';
import { triggerAt } from './trigger.js';

/** Half of it shows; the other half is room to find the trigger in. */
const FFT_SIZE = 4096;
const SHOWN = FFT_SIZE / 2;
/** A point for every other sample is enough for a line this wide. */
const STEP = 2;
/** How long a line glows on, in ms. */
const AFTERGLOW_MS = 120;
/** How much of the height a full scale wave takes. */
const SCALE = 0.9;

/** Draws the waveform of what plays in `container`. */
export function show(host, container, visualizer) {
  const canvas = document.createElement('canvas');
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(canvas);

  const context = canvas.getContext('2d');
  const analyser = visualizer.analyser({ fftSize: FFT_SIZE });
  /** The last lines, the newest at the end: `{ points, at }`. */
  let lines = [];

  const trace = points => {
    const { width, height } = canvas;
    context.beginPath();
    points.forEach((sample, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = (1 - sample * SCALE) * (height / 2);
      if (i) context.lineTo(x, y);
      else context.moveTo(x, y);
    });
  };
  const stroke = (width, alpha) => {
    context.lineWidth = width * devicePixelRatio;
    context.globalAlpha = alpha;
    context.stroke();
  };

  visualizer.animate({
    style() {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      // setting the size clears the canvas
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      context.strokeStyle = getComputedStyle(canvas).color;
      context.lineJoin = 'round';
    },
    draw(now) {
      const samples = analyser.samples();
      const start = triggerAt(samples, FFT_SIZE - SHOWN);
      const points = Float32Array.from(
        { length: SHOWN / STEP },
        (_, i) => samples[start + i * STEP],
      );
      const old = lines.filter(({ at }) => now - at < AFTERGLOW_MS);
      lines = [...old, { points, at: now }];

      context.clearRect(0, 0, canvas.width, canvas.height);
      for (const { points, at } of old) {
        trace(points);
        stroke(2, 0.35 * (1 - (now - at) / AFTERGLOW_MS) ** 2);
      }
      trace(points);
      stroke(9, 0.15);
      stroke(2, 1);
      // a flat line is at rest, once those before it are gone
      return lines.some(({ points }) => points.some(sample => sample !== 0));
    },
  });
}
