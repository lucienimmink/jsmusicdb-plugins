/**
 * ListenBrainz playlists: the Weekly Jams ListenBrainz makes for you, as far as
 * they are in the collection. How a playlist is shown is in list.js.
 */
import { definePlaylist, followAccount } from './list.js';

const JSPF = 'https://musicbrainz.org/doc/jspf#playlist';

const isWeeklyJams = ({ title, extension }) =>
  extension?.[JSPF]?.additional_metadata?.algorithm_metadata?.source_patch ===
    'weekly-jams' || /weekly jams/i.test(title ?? '');

/** The id of the newest Weekly Jams among the playlists made for a user. */
export const newestJams = playlists =>
  playlists
    .map(({ playlist }) => playlist)
    .filter(isWeeklyJams)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]
    ?.identifier?.split('/')
    .filter(Boolean)
    .pop();

export function activate(host) {
  definePlaylist(host, 'weekly-jams', {
    title: 'Weekly Jams',
    empty: 'ListenBrainz has not made Weekly Jams for you yet',
    async read() {
      const user = await host.accounts.user('listenbrainz');
      if (!user) throw new Error('No ListenBrainz account linked');
      const made = await host.scrobbling.read(
        'listenbrainz',
        `/user/${encodeURIComponent(user)}/playlists/createdfor`,
      );
      const id = newestJams(made?.playlists ?? []);
      if (!id) return { name: 'Weekly Jams', songs: [] };
      const answer = await host.scrobbling.read(
        'listenbrainz',
        `/playlist/${id}`,
      );
      const { title, track = [] } = answer?.playlist ?? {};
      return {
        name: title ?? 'Weekly Jams',
        songs: track.map(({ title, creator }) => ({
          artist: creator ?? '',
          track: title ?? '',
        })),
      };
    },
  });
  followAccount(host, 'listenbrainz', ['weekly-jams']);
}
