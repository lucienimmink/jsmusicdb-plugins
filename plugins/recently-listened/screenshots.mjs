/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots recently-listened`; see scripts/screenshots.mjs. This file
 * stays out of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'recently-listened',
      route: '/',
      settle: 2500,
      prepare: async ({ page }) => {
        const list = await page.waitForSelector('>>> recently-listened-list', {
          visible: true,
          timeout: 15000,
        });
        await list.evaluate(element =>
          element.scrollIntoView({ block: 'center' }),
        );
      },
    },
  ],
};
