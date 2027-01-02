/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots librefm`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  mocks: [{ url: 'method=auth.getToken', json: { token: 'example' } }],
  shots: [
    {
      name: 'librefm',
      route: '/settings/accounts',
      prepare: async ({ click, openLink, sleep }) => {
        await openLink('librefm');
        await click('Continue');
        await sleep(500);
      },
    },
  ],
};
