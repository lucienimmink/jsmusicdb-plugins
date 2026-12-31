/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots listenbrainz-playlists`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const ID = '00000000-0000-0000-0000-000000000001';
const jams = {
  title: 'Weekly Jams for demo',
  date: '2026-12-14T00:00:00Z',
  identifier: `https://listenbrainz.org/playlist/${ID}`,
};
const track = [
  ['Faun', 'Nimue'],
  ['Nightwish', 'Wishmaster'],
  ['Threshold', 'Unforgiven'],
  ['Rammstein', 'Sonne'],
  ['Depeche Mode', 'Somebody'],
  ['Machine Head', 'Beautiful Mourning'],
  ['Eurythmics', 'Sex Crime (1984)'],
  ['Ayreon', 'Everybody Dies'],
  ['The Imaginary Band', 'A Song Nobody Has'],
].map(([creator, title]) => ({ creator, title }));

export default {
  mocks: [
    {
      url: '/playlists/createdfor',
      json: { playlists: [{ playlist: jams }] },
    },
    { url: `/playlist/${ID}`, json: { playlist: { ...jams, track } } },
  ],
  shots: [
    {
      name: 'listenbrainz-playlists',
      route: '/playlists/listenbrainz-playlists.weekly-jams',
      settle: 3000,
    },
  ],
};
