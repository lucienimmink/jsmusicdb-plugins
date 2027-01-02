/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots listenbrainz`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'listenbrainz',
      route: '/settings/accounts',
      prepare: async ({ openLink, page }) => {
        await openLink('listenbrainz');
        await (
          await page.waitForSelector('>>> #token')
        ).type('00000000-0000-0000-0000-000000000000');
      },
    },
  ],
};
