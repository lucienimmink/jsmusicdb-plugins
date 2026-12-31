/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots radio`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const ARTIST = 'Epica';

export default {
  shots: [
    {
      name: 'radio-artist',
      route: '/playlists/radio.artist',
      settle: 1000,
      prepare: async ({ page }) => {
        const select = await page.waitForSelector(
          '>>> plugin-playlist-source >>> select',
        );
        await select.select(ARTIST);
        await page.waitForSelector('>>> playlists-nav >>> track-in-list', {
          timeout: 45_000,
        });
      },
    },
    {
      name: 'radio',
      route: 'album',
      settle: 3000,
      prepare: async ({ click, sleep }) => {
        await click('Track menu');
        await sleep(1000);
      },
    },
  ],
};
