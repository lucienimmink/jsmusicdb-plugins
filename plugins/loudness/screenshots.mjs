/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots loudness`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // turns loudness on, which saves its preset and plays it
  setup: async ({ navigate, click, sleep }) => {
    await navigate('/playing');
    await click('Loudness');
    await sleep(1000);
  },
  shots: [
    {
      name: 'loudness-equalizer',
      route: '/settings/playback',
      prepare: ({ openEqualizer }) => openEqualizer(),
    },
  ],
};
