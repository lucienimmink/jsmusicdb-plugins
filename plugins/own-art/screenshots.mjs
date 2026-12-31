/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots own-art`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'own-art',
      route: '/settings/plugins',
      settle: 1500,
      prepare: async ({ click, page }) => {
        await click('Own album art');
        const input = await page.waitForSelector(
          '>>> plugins-preferences >>> .entry-row input',
        );
        await input.evaluate(input => {
          input.value = 'https://music.example.com/art/{artist}/{album}.jpg';
          for (const type of ['input', 'change']) {
            input.dispatchEvent(
              new Event(type, { bubbles: true, composed: true }),
            );
          }
          input.blur();
        });
      },
    },
  ],
};
