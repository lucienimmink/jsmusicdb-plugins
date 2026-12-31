/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots listenbrainz-releases`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const release = (artist, name, date, type = 'Album', secondary) => ({
  artist_credit_name: artist,
  release_name: name,
  release_date: date,
  release_mbid: '00000000-0000-0000-0000-000000000000',
  release_group_primary_type: type,
  release_group_secondary_type: secondary,
});
// made up, by artists in the collection the screenshots are taken in
const releases = [
  release('Nightwish', 'Northern Letters', '2026-12-18'),
  release('Rammstein', 'Stahlwerk', '2026-12-11', 'EP'),
  release('Faun', 'Midwinter', '2026-12-04', 'Album', 'Live'),
  release('Depeche Mode', 'Signals', '2026-11-27'),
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
