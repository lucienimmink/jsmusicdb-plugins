/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots vu-meters`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
// With the steady sound of the mocks, -2 VU on the left and +1 VU on the
// right, instead of the music: they look the same every time.
export default {
  shots: [
    { name: 'vu-meters', visualizer: 'modern', live: false },
    { name: 'vu-meters-classic', visualizer: 'classic', live: false },
  ],
};
