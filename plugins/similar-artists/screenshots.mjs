/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots similar-artists`; see scripts/screenshots.mjs. This file
 * stays out of the plugin's zip.
 */

// Made up, so the dialog shows the same artists every time: those in the
// collection the screenshots use (as in JSMusicDB's screenshot mocks), with
// some that are not, which the dialog leaves out. Cut down to what the plugin
// reads.
const similar = [
  'Star One',
  'Threshold',
  'Epica',
  'Nightwish',
  'Within Temptation',
  'Devin Townsend',
  'Sirenia',
  'Machine Head',
  'Metallica',
];

export default {
  mocks: [
    {
      url: [
        'https://ws.audioscrobbler.com/',
        'method=artist.getsimilar',
        'artist=Ayreon',
      ],
      json: {
        similarartists: { artist: similar.map(name => ({ name })) },
      },
    },
  ],
  shots: [
    {
      name: 'similar-artists',
      route: 'artist',
      prepare: async ({ click, page }) => {
        await click('Similar artists');
        await page.waitForSelector('>>> dialog[open] .boxed-list', {
          timeout: 15000,
        });
      },
    },
  ],
};
