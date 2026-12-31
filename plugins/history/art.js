import { findOwnNames } from './names.js';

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
 * <album-art> is given. With `ownNames`, an artist that Last.fm made another
 * one of has its own name back, as `name` or `artist`.
 */
export const findInCollection = async (host, history, ownNames = false) => {
  const items = Object.keys(QUERY).flatMap(ranking =>
    history[ranking].map(item => ({ ranking, item })),
  );
  const found = new Map();
  const look = async (list, more = () => ({})) => {
    const answers = await host.library.match(
      list.map(({ ranking, item }) => QUERY[ranking](item)),
    );
    list.forEach(({ ranking, item, of = item }, index) => {
      const answer = answers[index];
      const art = answer?.path ? FOUND[ranking](answer) : undefined;
      if (art) found.set(of, { path: answer.path, art, ...more(item) });
    });
  };
  await look(items);
  if (!ownNames) return found;

  const artistOf = ({ ranking, item }) =>
    ranking === 'artists' ? item.name : item.artist;
  const missing = items.filter(({ item }) => !found.has(item));
  const names = await findOwnNames(host, [
    ...new Set(missing.map(artistOf).filter(Boolean)),
  ]);
  const renamed = missing
    .filter(entry => names.has(artistOf(entry)))
    .map(entry => {
      const { ranking, item } = entry;
      const own = names.get(artistOf(entry));
      // the id is of the artist Last.fm made of it
      const { mbid: _, ...rest } = item;
      return {
        ranking,
        of: item,
        item: {
          ...rest,
          ...(ranking === 'artists' ? { name: own } : { artist: own }),
        },
      };
    });
  if (!renamed.length) return found;
  const shown = ({ name, artist }) => ({ name, artist });
  for (const { ranking, of, item } of renamed)
    found.set(of, { art: serviceArt(ranking, item), ...shown(item) });
  await look(renamed, shown);
  return found;
};
