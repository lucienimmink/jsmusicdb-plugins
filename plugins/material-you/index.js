/**
 * A skin is only CSS: skin.css gives the app's custom properties other
 * values. The app puts it over its own look once it is chosen in
 * Preferences › Appearance.
 */
export function activate(host) {
  host.skins.define('material-you', {
    title: 'Material You',
    stylesheet: 'skin.css',
  });
  host.skins.define('glass', {
    title: 'Material You Glass',
    stylesheet: 'glass.css',
    modern: true,
  });
  host.skins.define('expressive', {
    title: 'Material 3 Expressive',
    stylesheet: 'expressive.css',
    modern: true,
  });
}
