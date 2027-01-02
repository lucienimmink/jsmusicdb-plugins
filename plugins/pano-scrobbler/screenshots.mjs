/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots pano-scrobbler`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'pano-scrobbler',
      route: '/settings/plugins',
      prepare: async ({ click, sleep }) => {
        await click('Pano Scrobbler');
        await sleep(500);
        await click('Pano Scrobbler runs on this device');
      },
    },
  ],
};
