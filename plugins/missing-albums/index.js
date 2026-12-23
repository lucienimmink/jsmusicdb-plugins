/**
 * Missing albums: a button on the artist page that opens a dialog with the
 * artist's albums on MusicBrainz that are not in the collection. What
 * MusicBrainz knows is read in discography.js, compared with the collection
 * in compare.js and shown by dialog.js.
 */
import { openMissing } from './dialog.js';
import { createDiscography } from './discography.js';

const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';

export function activate(host) {
  const discography = createDiscography(host);
  host.artistActions.define('missing', {
    // nobody has all albums by various artists
    available: ({ name, mbid }) =>
      mbid !== VARIOUS_ARTISTS && !/^various( artists)?$/i.test(name.trim()),
    run: artist => openMissing(host, discography, artist),
  });
}
