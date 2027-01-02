/** The styles, by what the setting calls them. */
export const STYLES = {
  'macOS 11 and later': { stylesheet: 'skin.css', modern: true },
  'Yosemite (10.10)': { stylesheet: 'yosemite.css', modern: true },
  'Snow Leopard (10.6)': { stylesheet: 'snow-leopard.css' },
  'Cheetah (10.0)': { stylesheet: 'cheetah.css' },
};

/** One skin: another style is the same skin with another stylesheet. */
export function activate(host) {
  const define = () =>
    host.skins.define('macos', {
      title: 'macOS',
      ...(STYLES[host.settings.get('style')] ?? Object.values(STYLES)[0]),
      // Preferences shows this setting below the choice of a skin
      styles: 'style',
      // the plugin that this one was before JSMusicDB 6.0
      replaces: { 'aqua/aqua': 'macOS 11 and later' },
    });
  define();
  host.settings.on('change', define);
}
