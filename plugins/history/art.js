/** What the library is asked for an item of each ranking. */
const QUERY = {
  artists: ({ name }) => ({ artist: name }),
  albums: ({ name, artist = '' }) => ({ artist, album: name }),
  tracks: ({ name, artist = '' }) => ({ artist, track: name }),
};

/** The art for what the library found: its own names, so the same art. */
const FOUND = {
  artists: ({ name, mbid }) => ({ artist: name, mbid }),
  albums: ({ name, artist, mbid }) => ({ artist, album: name, mbid }),
  // without an album there is no such track
  tracks: ({ album, albumArtist, mbid }) =>
    album ? { artist: albumArtist, album, mbid } : undefined,
};

/**
 * The art for an item not in the collection: the service's names, and the
 * MusicBrainz id it gave (an artist's for an artist, a release's otherwise).
 */
export const serviceArt = (ranking, { name, artist = '', album, mbid }) =>
  ranking === 'artists'
    ? { artist: name, mbid }
    : { artist, album: ranking === 'albums' ? name : album, mbid };

/**
 * Finds the items of a history in the collection: a Map from each one found
 * to `{ path, art }`, with its page (of a track, its album's) and what
 * <album-art> is given.
 */
export const findInCollection = async (host, history) => {
  const items = Object.keys(QUERY).flatMap(ranking =>
    history[ranking].map(item => ({ ranking, item })),
  );
  const answers = await host.library.match(
    items.map(({ ranking, item }) => QUERY[ranking](item)),
  );
  const found = new Map();
  items.forEach(({ ranking, item }, index) => {
    const answer = answers[index];
    const art = answer?.path ? FOUND[ranking](answer) : undefined;
    if (art) found.set(item, { path: answer.path, art });
  });
  return found;
};
