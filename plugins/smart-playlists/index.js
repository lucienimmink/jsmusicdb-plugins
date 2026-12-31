/**
 * Smart playlists: an entry on the playlists page where rules make the
 * playlist. The rules are kept, not the tracks, so new music joins by itself.
 */
import { createTracks } from './tracks.js';

export function activate(host) {
  const tracks = createTracks(host);
  host.playlistSources.define('smart', async (container, source) =>
    (await import('./view.js')).drawSource(host, tracks, container, source),
  );
}
