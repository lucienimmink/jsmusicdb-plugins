/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots yaru`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // without the album art's accent, to show the theme's own
  shots: [
    {
      name: 'yaru',
      route: 'album',
      settings: { skin: 'yaru/yaru', dynamicTheme: false },
    },
  ],
};
