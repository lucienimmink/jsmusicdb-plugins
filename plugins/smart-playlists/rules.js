/** What a smart playlist asks for, and the tracks that match it. */

export const ORDERS = {
  random: 'Random',
  newest: 'Newest first',
  oldest: 'Oldest first',
  artist: 'By artist',
  longest: 'Longest first',
};

export const EMPTY = {
  name: '',
  artist: '',
  album: '',
  title: '',
  from: '',
  to: '',
  longer: '',
  shorter: '',
  type: '',
  order: 'random',
  limit: '100',
};

const plain = text =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/** Any of the names between commas is in the text. */
const holds = rule => {
  const names = plain(rule).split(',').map(plain).filter(Boolean);
  return names.length
    ? text => names.some(name => plain(text).includes(name))
    : undefined;
};

const number = rule => {
  const value = Number(String(rule).replace(',', '.'));
  return String(rule).trim() && Number.isFinite(value) ? value : undefined;
};

/** Whether the rules leave anything out: without, all tracks match. */
export const hasRules = rules =>
  Object.keys(EMPTY).some(
    key =>
      !['name', 'order', 'limit'].includes(key) &&
      String(rules[key] ?? '').trim(),
  );

export const matches = rules => {
  const artist = holds(rules.artist);
  const album = holds(rules.album);
  const title = holds(rules.title);
  const from = number(rules.from);
  const to = number(rules.to);
  const longer = number(rules.longer);
  const shorter = number(rules.shorter);
  const checks = [
    artist && (track => artist(track.artist) || artist(track.albumArtist)),
    album && (track => album(track.album)),
    title && (track => title(track.title)),
    from !== undefined && (track => track.year >= from),
    to !== undefined && (track => track.year <= to),
    longer !== undefined && (track => track.duration >= longer * 60),
    shorter !== undefined && (track => track.duration <= shorter * 60),
    rules.type && (track => track.type === rules.type),
  ].filter(Boolean);
  return track => checks.every(check => check(track));
};

/** A number from 0 to 1 of a text: the same shuffle until it changes. */
const chance = text => {
  let hash = 2166136261;
  for (const letter of text) {
    hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
};

const inAlbum = (a, b) =>
  plain(a.albumArtist).localeCompare(plain(b.albumArtist)) ||
  (a.year ?? 0) - (b.year ?? 0) ||
  a.album.localeCompare(b.album) ||
  a.disc - b.disc ||
  a.number - b.number;

const sorted = (tracks, order, seed) => {
  if (order === 'random') {
    return tracks
      .map(track => ({ track, at: chance(`${seed} ${track.id}`) }))
      .sort((a, b) => a.at - b.at)
      .map(({ track }) => track);
  }
  const by = {
    newest: (a, b) => (b.year ?? 0) - (a.year ?? 0) || inAlbum(a, b),
    oldest: (a, b) =>
      (a.year ?? Infinity) - (b.year ?? Infinity) || inAlbum(a, b),
    longest: (a, b) => b.duration - a.duration,
    artist: inAlbum,
  }[order];
  return tracks.toSorted(by ?? inAlbum);
};

/** The tracks for these rules, and how many matched before the limit. */
export const pick = (tracks, rules, seed) => {
  if (!hasRules(rules)) return { tracks: [], total: 0 };
  const found = tracks.filter(matches(rules));
  const limit = number(rules.limit);
  return {
    total: found.length,
    tracks: sorted(found, rules.order, seed).slice(0, limit > 0 ? limit : 100),
  };
};
