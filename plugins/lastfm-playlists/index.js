/**
 * Last.fm playlists: your loved and your most played tracks, as far as they
 * are in the collection. How a playlist is shown is in list.js.
 */
import { definePlaylist, followAccount } from './list.js';

/** Last.fm gives this many loved tracks at a time. */
const LOVED = 1000;

const listOf = value => (Array.isArray(value) ? value : value ? [value] : []);
const songOf = ({ name, artist, playcount }) => ({
  artist: artist?.name ?? '',
  track: name ?? '',
  plays: Number(playcount) || 0,
});

export function activate(host) {
  const read = async (method, params) => {
    const user = await host.accounts.user('lastfm');
    if (!user) throw new Error('No Last.fm account linked');
    const answer = await host.lastfm.get(
      method,
      { user, ...params },
      { fresh: true },
    );
    return { user, answer };
  };

  definePlaylist(host, 'loved', {
    title: 'Loved tracks',
    empty: 'You have not loved any tracks on Last.fm yet',
    async read() {
      const { user, answer } = await read('user.getLovedTracks', {
        limit: String(LOVED),
      });
      return {
        name: `Tracks ${user} loves`,
        songs: listOf(answer.lovedtracks?.track).map(songOf),
      };
    },
  });
  definePlaylist(host, 'top', {
    title: 'Most played tracks',
    empty: 'Last.fm has no plays of the last 3 months',
    async read(max) {
      const { user, answer } = await read('user.getTopTracks', {
        period: '3month',
        limit: String(max),
      });
      return {
        name: `Most played tracks by ${user} in the last 3 months`,
        songs: listOf(answer.toptracks?.track).map(songOf),
      };
    },
  });
  followAccount(host, 'lastfm', ['loved', 'top']);
}
