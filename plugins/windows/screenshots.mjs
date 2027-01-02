/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots windows`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
import { STYLES } from './index.js';

export default {
  // the newest in the accent of the album art, the older ones in their own
  shots: Object.entries(STYLES).map(([style, { stylesheet }]) => ({
    name:
      stylesheet === 'skin.css' ? 'windows-11' : stylesheet.replace('.css', ''),
    route: 'album',
    settings: {
      skin: 'windows/windows',
      dynamicTheme: stylesheet === 'skin.css',
    },
    pluginSettings: { windows: { style } },
  })),
};
