/**
 * A skin is only CSS: skin.css gives the app's custom properties other
 * values. The app puts it over its own look once it is chosen in
 * Preferences › Appearance.
 */
export function activate(host) {
  // the id is that of the skin after Material You, which this one replaced: who
  // had chosen it has this one now
  host.skins.define('material-you', {
    title: 'Material 3 Expressive',
    stylesheet: 'skin.css',
    modern: true,
  });
}
