import { bandLevel, bandRanges } from './bands.js';
import { peakHeight } from './peak.js';
import { styles } from './styles.js';

const FFT_SIZE = 8192;
const SMOOTHING = 0.7;

/** From which level the LEDs are in the middle and the high colour. */
const LED_MID = 0.475;
const LED_HIGH = 0.85;

const LOOKS = {
  bars: { bandsPerOctave: 6, barWidth: 0.9 },
  leds: { bandsPerOctave: 4, barWidth: 0.875 },
};

/**
 * Draws the spectrum of what plays in `container`.
 *
 * Only the bars and their peaks are drawn on the canvas. How they look is up
 * to its CSS (styles.js): `color` for the bars; for LEDs --led-low, --led-mid
 * and --led-high, the --led-size and --led-gap in px that its mask cuts the
 * bars up by, and the unlit LEDs. It gets --bands and --bar-width for those.
 */
export function show(host, container, visualizer, look) {
  const element = document.createElement('div');
  element.className = look;
  const canvas = document.createElement('canvas');
  element.append(canvas);
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(host.lit.css).styleSheet];
  root.append(element);

  const context = canvas.getContext('2d');
  const { bandsPerOctave, barWidth } = LOOKS[look];
  const analyser = visualizer.analyser({
    fftSize: FFT_SIZE,
    smoothing: SMOOTHING,
  });
  const bands = bandRanges(bandsPerOctave, visualizer.sampleRate, FFT_SIZE);
  const peaks = bands.map(() => ({ level: 0, since: 0 }));
  canvas.style.setProperty('--bands', bands.length);
  canvas.style.setProperty('--bar-width', barWidth);

  let fill = '';
  // in the canvas's own pixels: how far the LEDs are apart, and how many
  // whole ones fit above each other
  let pitch = 0;
  let rows = 0;

  /** The colours by height, which change between two rows of LEDs. */
  const ledColours = (low, mid, high) => {
    const { height } = canvas;
    const gradient = context.createLinearGradient(0, height, 0, 0);
    const rowAt = level =>
      Math.min((Math.ceil(level * rows) * pitch) / height, 1);
    gradient.addColorStop(0, low);
    gradient.addColorStop(rowAt(LED_MID), low);
    gradient.addColorStop(rowAt(LED_MID), mid);
    gradient.addColorStop(rowAt(LED_HIGH), mid);
    gradient.addColorStop(rowAt(LED_HIGH), high);
    return gradient;
  };

  const drawBar = (x, width, level, peak) => {
    const { height } = canvas;
    context.globalAlpha = level;
    context.fillRect(x, height, width, -level * height);
    context.globalAlpha = peak;
    context.fillRect(x, height * (1 - peak), width, 2 * devicePixelRatio);
  };
  /** Up to a whole LED, and one LED for the peak: the mask makes the gaps. */
  const drawLeds = (x, width, level, peak) => {
    const { height } = canvas;
    const lit = Math.round(level * rows);
    const top = Math.round(peak * rows);
    context.fillRect(x, height, width, -lit * pitch);
    if (top > lit) context.fillRect(x, height - top * pitch, width, pitch);
  };
  const drawBand = look === 'leds' ? drawLeds : drawBar;

  visualizer.animate({
    style() {
      const width = Math.round(canvas.clientWidth * devicePixelRatio);
      const height = Math.round(canvas.clientHeight * devicePixelRatio);
      // setting the size clears the canvas
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const style = getComputedStyle(canvas);
      fill = style.color;
      if (look !== 'leds') return;
      const value = name => style.getPropertyValue(name).trim();
      const ratio = height / (canvas.clientHeight || 1);
      const gap = parseFloat(value('--led-gap')) * ratio;
      pitch = parseFloat(value('--led-size')) * ratio + gap;
      rows = Math.floor((height + gap) / pitch);
      fill = ledColours(
        value('--led-low'),
        value('--led-mid'),
        value('--led-high'),
      );
    },
    draw(now) {
      const bandWidth = canvas.width / bands.length;
      const frequencies = analyser.frequencies();
      let moving = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = fill;
      bands.forEach((band, i) => {
        const level = bandLevel(frequencies, band);
        let peak = peakHeight(peaks[i], now);
        if (level >= peak) {
          peaks[i] = { level, since: now };
          peak = level;
        }
        if (peak <= 0) return;
        moving = true;
        drawBand(i * bandWidth, bandWidth * barWidth, level, peak);
      });
      context.globalAlpha = 1;
      return moving;
    },
  });
}
