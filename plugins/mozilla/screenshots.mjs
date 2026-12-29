/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots mozilla`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
export default {
  // without the album art's accent, to show the theme's own
  shots: ['firefox', 'thunderbird'].map(skin => ({
    name: skin,
    route: 'album',
    settings: { skin: `mozilla/${skin}`, dynamicTheme: false },
  })),
};
