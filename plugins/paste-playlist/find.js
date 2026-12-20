/**
 * Finds pasted tracks in the collection: first by name as the collection
 * matches names, all at once; then, for the lines still open, through a
 * search that overlooks case, accents, punctuation and extras such as
 * `(Remastered)`.
 */

const EXTRA = /\s*[([][^)\]]*[)\]]\s*/g;

/** A name, compared loosely. */
export const loose = name =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(EXTRA, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '');

const sameArtist = (track, artist) => {
  const wanted = loose(artist);
  return [track.artist, track.albumArtist].some(name => {
    const have = loose(name);
    return (
      have &&
      (have === wanted ||
        have.startsWith(`${wanted} `) ||
        wanted.startsWith(`${have} `))
    );
  });
};

/** The track that a search found for a reading, if one is the same. */
const pick = (found, { artist, title }) =>
  found.find(
    track =>
      loose(track.title) === loose(title) &&
      (artist === undefined || sameArtist(track, artist)),
  );

/**
 * Each of `tracks` (from parse) with the track of the collection it is, as
 * `found`, or without when the collection does not have it. Stops early when
 * `signal` aborts.
 */
export async function find(library, tracks, { signal } = {}) {
  const queries = tracks.flatMap(({ readings = [] }) =>
    readings.map(({ artist, title }) => ({ artist, track: title })),
  );
  const answers = queries.length ? await library.match(queries) : [];
  let at = 0;
  const results = await Promise.all(
    tracks.map(async track => {
      if (track.id) return { ...track, found: await library.track(track.id) };
      const readings = track.readings ?? [];
      const answer = answers.slice(at, (at += readings.length)).find(Boolean);
      return { ...track, found: answer };
    }),
  );
  // a search for each title still open, once
  const searches = new Map();
  const search = title => {
    const key = loose(title);
    if (!searches.has(key)) {
      searches.set(
        key,
        library.search(title).then(
          ({ tracks }) => tracks,
          () => [],
        ),
      );
    }
    return searches.get(key);
  };
  for (const result of results) {
    if (result.found || result.id || signal?.aborted) continue;
    const readings = result.title
      ? [{ title: result.title }]
      : (result.readings ?? []);
    for (const reading of readings) {
      result.found = pick(await search(reading.title), reading);
      if (result.found) break;
    }
  }
  return results;
}
