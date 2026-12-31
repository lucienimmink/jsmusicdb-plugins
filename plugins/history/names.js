/**
 * Last.fm corrects the artists of scrobbles, for some to another artist: it
 * makes Kalandra, the band, Petr Kalandra. This finds the artist of the
 * collection that Last.fm made another one of.
 */

/** Names to ask Last.fm about, for each artist that is not in the collection. */
const CANDIDATES = 4;

const wordsOf = name =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word && word !== 'the');

/** How many letters to change, add or leave out to get from one to the other. */
const distance = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row[b.length];
};

/** How far apart two names are, or undefined when they are not alike. */
const apart = (a, b) => {
  if (!a.length || !b.length) return undefined;
  const [one, other] = [a.join(' '), b.join(' ')];
  const within = (few, many) => few.every(word => many.includes(word));
  const close = Math.min(2, Math.floor(Math.min(one.length, other.length) / 3));
  const near = Math.abs(one.length - other.length) <= close;
  const steps = near ? distance(one, other) : Infinity;
  if (steps <= close) return steps;
  // Kalandra and Petr Kalandra: after those that differ by a letter
  if (within(a, b) || within(b, a))
    return 3 + Math.abs(one.length - other.length);
  return undefined;
};

/** The names of `own` that are like `name`, the closest first. */
export const alike = (name, own) => {
  const words = wordsOf(name);
  return own
    .map(({ name: other, words: others }) => ({
      other,
      steps: other === name ? undefined : apart(words, others),
    }))
    .filter(({ steps }) => steps !== undefined)
    .sort((a, b) => a.steps - b.steps)
    .slice(0, CANDIDATES)
    .map(({ other }) => other);
};

/**
 * A Map from each of `names`, artists as Last.fm has them, to the collection's
 * artist it was made of. Only when Last.fm says that it corrects the one to
 * the other: being alike is not enough.
 */
export const findOwnNames = async (host, names) => {
  if (!names.length) return new Map();
  const own = (await host.library.artists()).map(({ name }) => ({
    name,
    words: wordsOf(name),
  }));
  const correctedTo = async artist => {
    try {
      const { corrections } = await host.lastfm.get('artist.getcorrection', {
        artist,
      });
      return corrections?.correction?.artist?.name;
    } catch {
      return undefined;
    }
  };
  const found = await Promise.all(
    names.map(async name => {
      const candidates = alike(name, own);
      const corrected = await Promise.all(candidates.map(correctedTo));
      const at = corrected.findIndex(
        other => other?.toLowerCase() === name.toLowerCase(),
      );
      return [name, candidates[at]];
    }),
  );
  return new Map(found.filter(([, other]) => other));
};
