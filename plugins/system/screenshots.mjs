/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots system`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'system',
      route: '/',
      sizes: ['wide'],
      settings: { skin: 'system/system' },
      prepare: async ({ page, click, sleep }) => {
        await page.evaluate(() =>
          document.querySelector('lit-musicdb')._openDialog('preferences'),
        );
        await sleep(500);
        await click('Appearance');
      },
    },
  ],
};
