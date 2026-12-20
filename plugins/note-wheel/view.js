import { follow, noteLevels } from './notes.js';
import { styles } from './styles.js';
import { half } from './wheel.js';

/** Long, to tell low notes apart. */
const FFT_SIZE = 16384;

/** Draws the wheel in `container`. */
export function show(host, container, visualizer) {
  const { lit } = host;
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(lit.css).styleSheet];
  lit.render(
    lit.html`<div class="wheel">${half(lit, 'left')}${half(lit, 'right')}</div>`,
    root,
  );
  const find = side => [...root.querySelectorAll(`.${side} .note`)];
  // the right half has the first six
  const notes = [...find('right'), ...find('left')].map(({ style }) => ({
    style,
    level: 0,
  }));
  const analyser = visualizer.analyser({ fftSize: FFT_SIZE, smoothing: 0.5 });
  let drawnAt = 0;

  visualizer.animate({
    draw(now) {
      const elapsed = now - drawnAt;
      drawnAt = now;
      const levels = noteLevels(analyser.frequencies(), visualizer.sampleRate);
      let moving = false;
      notes.forEach((note, i) => {
        const level = follow(note.level, levels[i], elapsed);
        note.level = level < 0.005 ? 0 : level;
        note.style.setProperty('--level', note.level.toFixed(3));
        if (note.level) moving = true;
      });
      return moving;
    },
  });
}
