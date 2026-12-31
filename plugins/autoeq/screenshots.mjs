/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots autoeq`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const profile = (name, by) => ({ name, by, path: 'x' });
const profiles = [
  profile('Sennheiser HD 600', 'oratory1990'),
  profile('Sennheiser HD 600', 'crinacle on GRAS 43AG-7'),
  profile('Sennheiser HD 600', 'Rtings on Bruel & Kjaer 5128'),
  profile('Sennheiser HD 600 (2020)', 'crinacle on GRAS 43AG-7'),
];

export default {
  // the list itself is not JSON: it is put in the plugin's storage
  storage: { index: { at: Date.UTC(2100, 0), profiles } },
  shots: [
    {
      name: 'autoeq',
      route: '/settings/plugins',
      settle: 1500,
      prepare: async ({ click, page, sleep }) => {
        await click('AutoEQ');
        await sleep(500);
        await click('Headphones');
        const input = await page.waitForSelector('>>> #autoeq-search');
        await input.type('HD 600');
        await sleep(500);
      },
    },
  ],
};
