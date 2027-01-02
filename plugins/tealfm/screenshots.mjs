/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots tealfm`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'tealfm',
      route: '/settings/accounts',
      prepare: async ({ openLink, page }) => {
        await openLink('tealfm');
        await (
          await page.waitForSelector('>>> #handle')
        ).type('demo.bsky.social');
        await (
          await page.waitForSelector('>>> #password')
        ).type('xxxx-xxxx-xxxx-xxxx');
      },
    },
  ],
};
