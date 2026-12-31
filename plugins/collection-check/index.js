/**
 * Collection check: a page with what may be wrong in the collection. What is
 * looked for is in checks.js.
 */
import { createTracks } from './tracks.js';

export function activate(host) {
  const tracks = createTracks(host);
  host.pages.define('/{:check}?', {
    element: 'collection-check-page',
    load: async () => (await import('./page.js')).define(host, tracks),
  });
}
