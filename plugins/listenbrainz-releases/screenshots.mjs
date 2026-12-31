/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots listenbrainz-releases`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const release = (artist, name, type = 'Album', secondary) => ({
  artist_credit_name: artist,
  release_name: name,
  release_date: '2026-12-01',
  release_mbid: '00000000-0000-0000-0000-000000000000',
  release_group_primary_type: type,
  release_group_secondary_type: secondary,
});
// made up, by artists in the collection the screenshots are taken in
const releases = [
  release('Nightwish', 'Northern Letters'),
  release('Rammstein', 'Stahlwerk', 'EP'),
  release('Faun', 'Midwinter', 'Album', 'Live'),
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
