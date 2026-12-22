/**
 * Similar artists: a button on the artist page that opens a dialog with the
 * artists Last.fm finds similar, as far as they are in the collection. The
 * dialog is in similar.js.
 */
import { openSimilar } from './similar.js';

export function activate(host) {
  host.artistActions.define('similar', {
    // no button in an app without a Last.fm key
    available: () => host.lastfm.available,
    run: artist => openSimilar(host, artist),
  });
}
