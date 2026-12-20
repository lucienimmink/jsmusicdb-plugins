import { bandRanges } from './bands.js';
import { curtainAt, follow, partLevels } from './curtains.js';
import { styles } from './styles.js';

const FFT_SIZE = 2048;
/** The canvas is small: CSS makes it as large as the window, and so soft. */
const WIDTH = 240;
const HEIGHT = 120;
/** After a pause or a hidden page, go on as if it was no longer than this. */
const MAX_ELAPSED_MS = 50;

const CURTAINS = ['bass', 'middle', 'treble'];

/** Draws the curtains in `container`. */
export function show(host, container, visualizer) {
  const element = document.createElement('div');
  element.className = 'aurora';
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  /** For each curtain an element with its colour, and one ray of its light. */
  const curtains = CURTAINS.map(className => {
    const colour = document.createElement('span');
    colour.className = className;
    const ray = document.createElement('canvas');
    ray.width = 1;
    ray.height = HEIGHT;
    return { colour, ray };
  });
  element.append(canvas, ...curtains.map(({ colour }) => colour));
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(element);

  const context = canvas.getContext('2d');
  const analyser = visualizer.analyser({ fftSize: FFT_SIZE });
  const octaves = bandRanges(1, visualizer.sampleRate, FFT_SIZE);
  let levels = [0, 0, 0];
  let phase = 0;
  let drawnAt = -Infinity;

  visualizer.animate({
    style() {
      for (const { colour, ray } of curtains) {
        const light = ray.getContext('2d');
        // bright just above its lower edge, and fading upwards
        const fade = light.createLinearGradient(0, 0, 0, HEIGHT);
        fade.addColorStop(0, 'transparent');
        fade.addColorStop(0.5, 'rgb(0 0 0 / 0.3)');
        fade.addColorStop(0.88, 'black');
        fade.addColorStop(1, 'transparent');
        light.globalCompositeOperation = 'copy';
        light.fillStyle = fade;
        light.fillRect(0, 0, 1, HEIGHT);
        light.globalCompositeOperation = 'source-in';
        light.fillStyle = getComputedStyle(colour).color;
        light.fillRect(0, 0, 1, HEIGHT);
      }
    },
    draw(now) {
      const elapsed = Math.min(now - drawnAt, MAX_ELAPSED_MS);
      drawnAt = now;
      const targets = partLevels(analyser.frequencies(), octaves);
      levels = levels.map((level, i) => follow(level, targets[i], elapsed));
      // stands still in silence, and drifts faster with more bass
      const loudest = Math.max(...levels);
      phase += (elapsed / 1000) * loudest * (0.5 + levels[0]);

      context.clearRect(0, 0, WIDTH, HEIGHT);
      curtains.forEach(({ ray }, i) => {
        for (let x = 0; x < WIDTH; x++) {
          const curtain = curtainAt(i, x / WIDTH, phase, levels);
          const { bottom, height, brightness } = curtain;
          context.globalAlpha = brightness;
          context.drawImage(
            ray,
            x,
            (bottom - height) * HEIGHT,
            1,
            height * HEIGHT,
          );
        }
      });
      return loudest > 0;
    },
  });
}
