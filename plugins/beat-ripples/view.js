import { bassPower, beatFinder } from './beats.js';
import { styles } from './styles.js';

/** Short, to be on time. */
const FFT_SIZE = 2048;
/** How long a ring is on its way, in ms. */
const RING_MS = 2200;

/** Draws a ring for every beat in `container`. */
export function show(host, container, visualizer) {
  const canvas = document.createElement('canvas');
  const art = document.createElement('div');
  art.className = 'art';
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(canvas, art);

  const context = canvas.getContext('2d');
  const analyser = visualizer.analyser({ fftSize: FFT_SIZE, smoothing: 0 });
  const findBeat = beatFinder();
  let rings = [];
  let start = 0;
  /** The middle of the art, from the top. */
  let middle = 0;

  visualizer.animate({
    style() {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      // setting the size clears the canvas
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      // from the sides of the art
      start = (art.clientWidth * devicePixelRatio) / 2;
      middle = (art.clientHeight * devicePixelRatio) / 2;
      context.strokeStyle = getComputedStyle(canvas).color;
    },
    draw(now) {
      const power = bassPower(analyser.frequencies(), visualizer.sampleRate);
      const strength = findBeat(power, now);
      rings = rings.filter(({ at }) => now - at < RING_MS);
      if (strength) rings.push({ at: now, strength });

      const { width, height } = canvas;
      const end = Math.hypot(width / 2, height - middle);
      context.clearRect(0, 0, width, height);
      for (const { at, strength } of rings) {
        // slower and fainter on the way
        const left = 1 - (now - at) / RING_MS;
        const radius = start + (end - start) * (1 - left ** 2);
        context.globalAlpha = (0.4 + 0.6 * strength) * left ** 1.5;
        context.lineWidth = (2 + 14 * strength * left) * devicePixelRatio;
        context.beginPath();
        context.arc(width / 2, middle, radius, 0, 2 * Math.PI);
        context.stroke();
      }
      return rings.length > 0;
    },
  });
}
