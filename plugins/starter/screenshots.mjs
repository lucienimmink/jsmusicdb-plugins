/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots starter`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // remembers the album that plays, and waits for its notice to go
  setup: async ({ navigate, routes, click, sleep }) => {
    await navigate(routes.album);
    await click('Remember this album');
    await sleep(6000);
  },
  shots: [
    { name: 'starter', route: '/plugins/starter/remembered' },
    {
      name: 'starter-home',
      route: '/',
      sizes: ['wide'],
      // the panels of plugins are the last on the page
      prepare: async ({ page }) => {
        const panel = await page.waitForSelector(
          '>>> ::-p-text(Remembered with Starter)',
        );
        await panel.evaluate(element =>
          element.scrollIntoView({ block: 'center' }),
        );
      },
    },
  ],
};
