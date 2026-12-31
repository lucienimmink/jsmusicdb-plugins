/**
 * Radio: starts one from a track's menu or on the playlists page, and has
 * ways to go on when a playlist ends. What it plays is picked in pick.js and
 * stations.js; pages.js has the playlists page.
 */
import { definePages } from './pages.js';
import { createPicker } from './pick.js';
import { createStations } from './stations.js';

const SIZE = 50;

export function activate(host) {
  const picker = createPicker(host);
  const stations = createStations(host);
  definePages(host, stations);
  host.on('library-refresh', () => picker.forget());

  host.trackActions.define('start', {
    async run(track) {
      host.notify(`Starting a radio from ${track.title}…`);
      const found = await picker.similar([track], SIZE - 1);
      if (!found.length) {
        host.notify(`Nothing in your collection goes with ${track.title}`);
        return;
      }
      await host.player.playTracks([track.id, ...found], {
        name: `Radio: ${track.title}`,
        continueWith: 'similar',
      });
    },
  });

  host.trackActions.define('artist', {
    available: track => host.lastfm.available && !!track.albumArtist,
    async run({ albumArtist }) {
      host.notify(`Creating artist radio for ${albumArtist}…`);
      const { name, tracks } = await stations.byArtist(albumArtist, {
        max: SIZE,
      });
      if (!tracks.length) {
        host.notify(`Could not create an artist radio for ${albumArtist}`);
        return;
      }
      await host.player.playTracks(tracks, { name, continueWith: 'artist' });
    },
  });

  host.queueProviders.define('similar', {
    title: 'Similar tracks',
    next: async ({ tracks, max }) => ({
      name: 'Similar tracks',
      tracks: await picker.similar(tracks, max),
    }),
  });
  host.queueProviders.define('decade', {
    title: 'The same decade',
    async next({ tracks, max }) {
      const { decade, ids } = await picker.sameDecade(tracks, max);
      return { name: `Music from the ${decade}s`, tracks: ids };
    },
  });
  host.queueProviders.define('artist', {
    title: 'Artist radio',
    next: ({ tracks, max, signal }) =>
      stations.byArtist(tracks[0].albumArtist, { max, signal }),
  });
  host.queueProviders.define('preference', {
    title: 'Radio by preference',
    next: ({ max, signal }) => stations.byPreference({ max, signal }),
  });
}
