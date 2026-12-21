/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots webhook-scrobbler`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  shots: [
    {
      name: 'webhook-scrobbler',
      route: '/settings/plugins',
      prepare: async ({ click, page }) => {
        await click('Webhook scrobbler');
        const input = await page.waitForSelector(
          '>>> preferences-dialog >>> input[type=url], >>> preferences-dialog >>> input[type=text]',
          { timeout: 10000 },
        );
        await input.evaluate(input => {
          input.value = 'https://home.example.com/hooks/scrobble';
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
