/**
 * A skin is only CSS: skin.css gives the app's custom properties other
 * values. The app puts it over its own look once it is chosen in
 * Preferences › Appearance.
 */
export function activate(host) {
  host.skins.define('aqua', {
    title: 'Aqua',
    stylesheet: 'skin.css',
    modern: true,
  });
}
