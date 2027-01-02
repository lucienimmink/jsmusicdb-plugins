/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots lastfm`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'lastfm',
      route: '/settings/accounts',
      prepare: async ({ openLink, page }) => {
        await openLink('lastfm');
        await (await page.waitForSelector('>>> #username')).type('demo');
        await (await page.waitForSelector('>>> #password')).type('password');
      },
    },
  ],
};
