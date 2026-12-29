/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots elementary`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // without the album art's accent, to show the theme's own
  shots: [
    {
      name: 'elementary',
      route: 'album',
      settings: { skin: 'elementary/elementary', dynamicTheme: false },
    },
  ],
};
