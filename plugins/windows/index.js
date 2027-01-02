/** The styles, by what the setting calls them. */
export const STYLES = {
  'Windows 11': { stylesheet: 'skin.css', modern: true },
  'Windows 10': { stylesheet: 'windows-10.css', modern: true },
  'Windows 7': { stylesheet: 'windows-7.css', modern: true },
  'Windows XP': { stylesheet: 'windows-xp.css' },
  'Windows 98': { stylesheet: 'windows-98.css' },
};

/** One skin: another style is the same skin with another stylesheet. */
export function activate(host) {
  const define = () =>
    host.skins.define('windows', {
      title: 'Windows',
      ...(STYLES[host.settings.get('style')] ?? Object.values(STYLES)[0]),
      // Preferences shows this setting below the choice of a skin
      styles: 'style',
      // the plugin that this one was before JSMusicDB 6.0
      replaces: { 'fluent/fluent': 'Windows 11' },
    });
  define();
  host.settings.on('change', define);
}
