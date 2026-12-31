/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots listenbrainz-releases`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const release = (artist, name) => ({
  artist_credit_name: artist,
  release_name: name,
  release_date: '2026-12-01',
  release_mbid: '00000000-0000-0000-0000-000000000000',
  release_group_primary_type: 'Album',
});
// made up, by artists in the collection the screenshots are taken in
const releases = [
  release('Nightwish', 'Northern Letters'),
  release('Rammstein', 'Stahlwerk'),
  release('Faun', 'Midwinter'),
  release('Depeche Mode', 'Signals'),
];

export default {
  mocks: [{ url: 'explore/fresh-releases', json: { payload: { releases } } }],
  shots: [
    {
      name: 'listenbrainz-releases',
      route: '/',
      settle: 3000,
      prepare: async ({ page, sleep }) => {
        const panel = await page.waitForSelector('>>> ::-p-text(New releases)');
        await panel.evaluate(element =>
          element.scrollIntoView({ block: 'center' }),
        );
        await sleep(1500);
      },
    },
  ],
};
