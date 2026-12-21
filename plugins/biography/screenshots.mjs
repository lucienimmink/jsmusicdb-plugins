/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots biography`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
// The text and the facts come from Last.fm, MusicBrainz and Wikipedia.
export default {
  shots: [
    {
      name: 'biography',
      route: 'artist',
      prepare: async ({ click, page }) => {
        await click('Biography');
        await page.waitForSelector('>>> dialog[open]', { timeout: 15000 });
      },
      settle: 4000,
    },
  ],
};
