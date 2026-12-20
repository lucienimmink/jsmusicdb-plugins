/**
 * Paste a playlist: an entry on the playlists page that makes a playlist of
 * pasted text, such as a list from a website or a playlist file, with the
 * tracks of the collection that it names. See README.md.
 */
export function activate(host) {
  host.playlistSources.define('paste', async (container, source) =>
    (await import('./view.js')).drawSource(host, container, source),
  );
}
