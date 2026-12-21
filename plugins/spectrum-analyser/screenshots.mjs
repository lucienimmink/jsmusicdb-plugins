/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots spectrum-analyser`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    { name: 'spectrum', visualizer: 'bars', settings: { smallArt: true } },
    { name: 'spectrum-leds', visualizer: 'leds' },
    // it shows the last eight seconds
    { name: 'spectrogram', visualizer: 'spectrogram', settle: 9000 },
  ],
};
