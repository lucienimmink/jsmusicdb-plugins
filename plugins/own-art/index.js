/**
 * Own album art: fills in the addresses from the settings, and gives the app
 * those where there is an image.
 */
const PLACE = /\{(artist|album|mbid)\}/g;

/** The address for this art; undefined when it needs what is not known. */
export function fillIn(template, query) {
  if (!template?.trim()) return undefined;
  let complete = true;
  const url = template.trim().replace(PLACE, (_, name) => {
    const value = query[name];
    if (!value) complete = false;
    return encodeURIComponent(value ?? '');
  });
  return complete && url.startsWith('https://') ? url : undefined;
}

/** Whether an image loads, as the app loads it. */
const loads = (url, signal) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    signal.addEventListener(
      'abort',
      () => {
        image.src = '';
        reject(signal.reason);
      },
      { once: true },
    );
    image.src = url;
  });

export function activate(host, exists = loads) {
  host.artSources.define('own', {
    title: 'Own album art',
    async find(query) {
      const url = fillIn(
        host.settings.get(query.album ? 'album' : 'artist'),
        query,
      );
      // the size of nearly all art in the app
      if (
        !url ||
        !(await exists(url.replaceAll('{size}', '400'), query.signal))
      )
        return undefined;
      return { url, direct: true };
    },
  });
}
