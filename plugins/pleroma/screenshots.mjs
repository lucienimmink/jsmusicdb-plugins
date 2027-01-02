/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots pleroma`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'pleroma',
      route: '/settings/accounts',
      prepare: async ({ openLink, page }) => {
        await openLink('pleroma');
        await (
          await page.waitForSelector('>>> #server')
        ).type('social.example.com');
      },
    },
  ],
};
