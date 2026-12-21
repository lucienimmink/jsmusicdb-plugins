/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots manual-scrobbling`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */

// Plays held back on a train ride, the morning before the mocks' "now":
// [artist, album, track, seconds]
const PLAYS = [
  ['Faun', 'HEX', 'Nimue', 254],
  ['Faun', 'HEX', 'Halloween', 236],
  ['Nightwish', 'Wishmaster [Bonus Track]', 'Wishmaster', 264],
  ['Nightwish', 'Wishmaster [Bonus Track]', 'Come Cover Me', 274],
  ['Threshold', 'Dividing Lines', 'Unforgiven', 433],
  ['Rammstein', 'Mutter', 'Sonne', 272],
  ['Depeche Mode', 'Some Great Reward', 'Somebody', 263],
  ['Depeche Mode', 'Some Great Reward', 'Master and Servant', 252],
  ['Ayreon', 'The Source', 'Star of Sirrah', 410],
  ['Ayreon', 'The Source', 'Everybody Dies', 266],
];
// 2026-12-18 09:00 in Amsterdam
const START = Date.parse('2026-12-18T08:00:00Z') / 1000;

let at = START;
const entries = PLAYS.map(([artist, album, track, duration], i) => {
  at += duration;
  return {
    id: `${at}-${i}`,
    artist,
    album,
    track,
    duration,
    scrobbledAt: at,
    // the first four were also held back from ListenBrainz
    pending: i < 4 ? ['lastfm', 'listenbrainz'] : ['lastfm'],
  };
}).reverse();

export default {
  storage: { entries },
  shots: [
    { name: 'manual-scrobbling', route: '/plugins/manual-scrobbling/saved' },
  ],
};
