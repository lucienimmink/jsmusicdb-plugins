import { dials } from './dials.js';
import { needlePosition, needleTarget } from './levels.js';
import { peakHeight } from './peak.js';
import { styles } from './styles.js';

/** The sound that a reading is taken over, in samples. */
const FFT_SIZE = 2048;

/** Draws a meter for the left and one for the right channel in `container`. */
export function show(host, container, visualizer, look) {
  const { lit } = host;
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(lit.css).styleSheet];
  const dial = dials(lit)[look];
  lit.render(
    lit.html`<div class="meters ${look}">${dial('L')} ${dial('R')}</div>`,
    root,
  );

  const readings = root.querySelectorAll('.reading');
  const meters = ['left', 'right'].map((channel, i) => ({
    analyser: visualizer.analyser({ channel, fftSize: FFT_SIZE }),
    style: readings[i].style,
    level: 0,
    peak: { level: 0, since: 0 },
  }));
  let drawnAt = 0;

  visualizer.animate({
    draw(now) {
      const elapsed = now - drawnAt;
      drawnAt = now;
      let moving = false;
      for (const meter of meters) {
        const target = needleTarget(meter.analyser.samples());
        const level = needlePosition(meter.level, target, elapsed);
        meter.level = level < 0.001 ? 0 : level;
        let peak = peakHeight(meter.peak, now);
        if (meter.level >= peak) {
          peak = meter.level;
          meter.peak = { level: peak, since: now };
        }
        meter.style.setProperty('--level', meter.level.toFixed(4));
        meter.style.setProperty('--peak', peak.toFixed(4));
        if (peak) moving = true;
      }
      return moving;
    },
  });
}
