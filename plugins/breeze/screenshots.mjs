/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots breeze`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // without the album art's accent, to show the theme's own
  shots: [
    {
      name: 'breeze',
      route: 'album',
      settings: { skin: 'breeze/breeze', dynamicTheme: false },
    },
  ],
};
