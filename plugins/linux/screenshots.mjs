/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots linux`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
import { STYLES } from './index.js';

export default {
  // one of each desktop, without the album art's accent, to show its own
  shots: Object.entries(STYLES)
    .filter(([, { stylesheet }]) => stylesheet.endsWith('/skin.css'))
    .map(([style, { stylesheet }]) => ({
      name: stylesheet.split('/')[1],
      route: 'album',
      settings: { skin: 'linux/linux', dynamicTheme: false },
      pluginSettings: { linux: { style } },
    })),
};
