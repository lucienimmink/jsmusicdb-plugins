/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots volume`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */

// Shows or hides the slider, which the app remembers on the device: on for
// the screenshots, in both layouts, and off again for those of the others.
const toggle = async ({ navigate, click, sleep }) => {
  await navigate('/playing');
  await click('Volume');
  await sleep(500);
};

export default {
  storage: { volume: 0.65 },
  setup: toggle,
  teardown: toggle,
  shots: [
    { name: 'volume', route: '/playing', settle: 1500 },
    // the slider and the seek bar as each system has them, for the website
    ...[
      ['material-you', 'material-you'],
      ['fluent', 'fluent'],
      ['breeze', 'linux', { linux: { style: 'Breeze (KDE Plasma)' } }],
      ['adwaita', 'linux', { linux: { style: 'Adwaita (GNOME)' } }],
    ].map(([name, skin, pluginSettings]) => ({
      name: `volume-${name}`,
      route: '/playing',
      sizes: ['narrow'],
      settle: 1500,
      settings: { skin: `${skin}/${skin}` },
      pluginSettings,
    })),
  ],
};
