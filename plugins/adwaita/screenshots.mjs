/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots adwaita`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // without the album art's accent, to show the theme's own
  shots: [
    {
      name: 'adwaita',
      route: 'album',
      settings: { skin: 'adwaita/adwaita', dynamicTheme: false },
    },
  ],
};
