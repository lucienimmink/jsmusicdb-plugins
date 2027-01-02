/** The styles, by what the setting calls them. */
export const STYLES = {
  'Material 3 Expressive (Android 16)': {
    stylesheet: 'skin.css',
    modern: true,
  },
  'Material You (Android 12)': { stylesheet: 'material-you.css' },
  'Material Design (Android 5)': { stylesheet: 'material.css' },
  'Holo (Android 4)': { stylesheet: 'holo.css' },
};

/** One skin: another style is the same skin with another stylesheet. */
export function activate(host) {
  const define = () =>
    host.skins.define('android', {
      title: 'Android',
      ...(STYLES[host.settings.get('style')] ?? Object.values(STYLES)[0]),
      // Preferences shows this setting below the choice of a skin
      styles: 'style',
      // the plugin that this one was before JSMusicDB 6.0
      replaces: {
        'material-you/material-you': 'Material 3 Expressive (Android 16)',
      },
    });
  define();
  host.settings.on('change', define);
}
