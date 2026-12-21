/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots loudness`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */

/** Turns loudness on, which saves its preset and plays it, or off again. */
const toggle = async ({ navigate, click, sleep }) => {
  await navigate('/playing');
  await click('Loudness');
  await sleep(1000);
};

export default {
  setup: toggle,
  // off, so the equalizer is as it was for the screenshots of the others
  teardown: toggle,
  shots: [
    {
      name: 'loudness-equalizer',
      route: '/settings/playback',
      prepare: ({ openEqualizer }) => openEqualizer(),
    },
  ],
};
