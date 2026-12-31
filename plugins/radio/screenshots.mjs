/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots radio`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'radio',
      route: 'album',
      settle: 3000,
      prepare: async ({ click, sleep }) => {
        await click('Track menu');
        await sleep(1000);
      },
    },
  ],
};
