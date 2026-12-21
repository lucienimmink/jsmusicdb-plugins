/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots spectrum-analyser`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
// With the steady sound of the mocks instead of the music, as in JSMusicDB's
// own screenshots: they look the same every time.
export default {
  shots: [
    {
      name: 'spectrum',
      visualizer: 'bars',
      settings: { smallArt: true },
      live: false,
    },
    { name: 'spectrum-leds', visualizer: 'leds', live: false },
    // it shows the last eight seconds
    {
      name: 'spectrogram',
      visualizer: 'spectrogram',
      live: false,
      settle: 9000,
    },
  ],
};
