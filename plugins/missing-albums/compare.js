/**
 * Compares a discography on MusicBrainz with the albums in the collection.
 *
 * MusicBrainz lists release groups: an album, whatever its edition. An album
 * in the collection has the id of a release: one edition. Titles tell most of
 * them apart without asking MusicBrainz for the group of every release.
 */

/** Edition suffixes, left out when the full title is not found. */
const EDITION =
  /\s*[([][^)\]]*\b(edition|remaster(ed)?|deluxe|expanded|anniversary|bonus|version|mono|stereo|reissue)\b[^)\]]*[)\]]\s*$/i;

/** A title without case, accents and punctuation. */
export const normalise = title => {
  const plain = String(title).trim().toLowerCase();
  const letters = plain
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '');
  // a title of only punctuation, such as "( )"
  return letters || plain.replace(/\s+/g, '');
};

/** What a release group is, besides an album: the settings that show it. */
export const kinds = ({ type, secondary }) => {
  const found = new Set();
  if (type === 'EP') found.add('ep');
  else if (type === 'Single') found.add('single');
  else if (type !== 'Album') found.add('other');
  for (const extra of secondary) {
    if (extra === 'Live') found.add('live');
    else if (extra === 'Compilation') found.add('compilation');
    // a soundtrack is an album like any other
    else if (extra !== 'Soundtrack') found.add('other');
  }
  return [...found];
};

const withTitle = (groups, name) => {
  const same = title => {
    const wanted = normalise(title);
    return groups.filter(group => normalise(group.title) === wanted);
  };
  const exact = same(name);
  return exact.length || !EDITION.test(name)
    ? exact
    : same(name.replace(EDITION, ''));
};

/** Of groups with the same title: the nearest year, then an album first. */
const likeliest = (candidates, { year }) => {
  const distance = ({ date }) =>
    year && date ? Math.abs(Number(date.slice(0, 4)) - year) : Infinity;
  const rank = group => kinds(group).length;
  return candidates.toSorted((a, b) => {
    const [first, second] = [distance(a), distance(b)];
    return first === second ? rank(a) - rank(b) : first - second;
  })[0];
};

/**
 * Which release groups are in the collection, and which albums only
 * MusicBrainz can place: those with a title it does not list, or lists more
 * than once. `releases` has the release group of releases already asked for;
 * null for a release MusicBrainz does not know.
 */
export const compare = (groups, albums, releases = new Map()) => {
  const ids = new Set(groups.map(({ id }) => id));
  const owned = new Set();
  const unsure = [];
  for (const album of albums) {
    const { mbid } = album;
    // the tags may hold the id of the release group itself
    const known = ids.has(mbid) ? mbid : releases.get(mbid);
    if (known) {
      owned.add(known);
      continue;
    }
    const candidates = withTitle(groups, album.name);
    if (candidates.length) owned.add(likeliest(candidates, album).id);
    if (mbid && candidates.length !== 1 && !releases.has(mbid)) {
      unsure.push(album);
    }
  }
  return { owned, unsure };
};
