/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots sleep-timer`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'sleep-timer',
      route: '/playing',
      settle: 1500,
      prepare: async ({ click, sleep, size }) => {
        if (size === 'narrow') await click('Now playing menu');
        await click('Sleep timer');
        await sleep(1000);
      },
    },
  ],
};
