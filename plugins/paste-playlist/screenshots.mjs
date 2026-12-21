/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots paste-playlist`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
// Tracks in the collection the screenshots are taken in, and one that is in
// none.
const text = `1. Faun - Nimue (4:14)
2. Nightwish – Wishmaster
3. Threshold - Unforgiven
4. Sonne by Rammstein
5. Depeche Mode - Somebody
6. Ayreon - Star of Sirrah
7. Machine Head - Beautiful Mourning
8. Eurythmics - Sex Crime (1984)
9. The Imaginary Band - A Song Nobody Has`;

export default {
  storage: { draft: { name: 'My train mix', text } },
  shots: [
    {
      name: 'paste-playlist',
      route: '/playlists/paste-playlist.paste',
      settle: 3000,
    },
  ],
};
