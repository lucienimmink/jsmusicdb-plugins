/**
 * The two radios that are made track by track: one by the artists the user
 * listens to, and one that goes from an artist to a similar one.
 */
import { shuffle } from './pick.js';

const MINUTE = 60;
/** The longest track of each rotation, and where to look when it has none. */
const ROTATIONS = {
  high: { longest: 15 * MINUTE, fallbacks: ['high', 'medium', 'low'] },
  medium: { longest: 6 * MINUTE, fallbacks: ['medium', 'low', 'high'] },
  low: { longest: 6 * MINUTE, fallbacks: ['low', 'medium', 'high'] },
};
const HIGH_ARTISTS = 10;
const TOP_ARTISTS = 25;
/** For each track, at most so many artists are tried. */
const TRIES = 10;
/** An artist comes back after so many tracks, where that is possible. */
const RECENT = 5;
/** The app waits 60 seconds for what follows a playlist. */
const TIME = 45_000;

/** Every third track is of the user's favourites, counted from 1. */
export const rotationFor = position =>
  (position - 1) % 3 === 0
    ? 'high'
    : (position - 1) % 5 === 0
      ? 'medium'
      : 'low';

const listOf = value => (Array.isArray(value) ? value : value ? [value] : []);

/** Runs `make` for a name once, and then gives the same answer. */
const once = make => {
  const made = new Map();
  return name => {
    if (!made.has(name)) made.set(name, make(name));
    return made.get(name);
  };
};

export function createStations(host, random = Math.random) {
  const { library, lastfm } = host;

  const ask = async (method, params) => {
    try {
      return await lastfm.get(method, { autocorrect: '1', ...params });
    } catch {
      // Last.fm does not know the artist
      return {};
    }
  };

  const ownTracks = async artist => {
    const albums = await library.albums(artist);
    const lists = await Promise.all(
      albums.map(album => library.tracks(album.artist, album.name)),
    );
    return lists.flat();
  };

  /**
   * A radio in the making. It ends when `signal` aborts, by rejecting, and
   * when it takes too long, with the tracks it has by then.
   */
  const start = ({ max, signal, onProgress }) => {
    const until = Date.now() + TIME;
    const ids = [];
    const popular = once(async artist => {
      const { toptracks } = await ask('artist.getTopTracks', {
        artist,
        limit: '50',
      });
      if (!toptracks) return ownTracks(artist);
      const queries = listOf(toptracks.track).map(({ name }) => ({
        artist,
        track: name,
      }));
      return (await library.match(queries)).filter(Boolean);
    });
    const add = (tracks, longest) => {
      const fit = tracks.filter(
        ({ id, duration }) => duration <= longest && !ids.includes(id),
      );
      if (!fit.length) return false;
      ids.push(fit[Math.floor(random() * fit.length)].id);
      onProgress?.(ids.length);
      return true;
    };
    return {
      ids,
      goesOn: () => ids.length < max && Date.now() < until,
      add,
      /** Adds a popular track of one of these; resolves with whose it is. */
      async addOf(artists, longest) {
        for (const artist of shuffle(artists, random).slice(0, TRIES)) {
          const tracks = await popular(artist);
          signal?.throwIfAborted();
          if (add(tracks, longest)) return artist;
        }
        return undefined;
      },
    };
  };

  /** By the artists the user played most in the last three months. */
  const byPreference = async options => {
    const user = await host.accounts.user('lastfm');
    if (!user) throw new Error('No Last.fm account linked');
    const { topartists } = await lastfm.get(
      'user.getTopArtists',
      { user, period: '3month', limit: '50' },
      { fresh: true },
    );
    const [known, all] = await Promise.all([
      library.match(
        listOf(topartists?.artist).map(({ name }) => ({ artist: name })),
      ),
      library.artists(),
    ]);
    options.signal?.throwIfAborted();
    const top = [
      ...new Set(known.filter(Boolean).map(({ name }) => name)),
    ].slice(0, TOP_ARTISTS);
    const inRotation = new Set(top);
    const artists = {
      high: top.slice(0, HIGH_ARTISTS),
      medium: top.slice(HIGH_ARTISTS),
      low: all.map(({ name }) => name).filter(name => !inRotation.has(name)),
    };
    const radio = start(options);
    const addNext = async () => {
      const { fallbacks } = ROTATIONS[rotationFor(radio.ids.length + 1)];
      for (const rotation of fallbacks) {
        const { longest } = ROTATIONS[rotation];
        if (await radio.addOf(artists[rotation], longest)) return true;
      }
      return false;
    };
    while (radio.goesOn() && (await addNext()));
    return {
      name: `Radio based on what ${user} listened to lately`,
      tracks: radio.ids,
    };
  };

  /** From this artist to a similar one, and on from there. */
  const byArtist = async (name, options) => {
    const radio = start(options);
    const similar = once(async artist => {
      const { similarartists } = await ask('artist.getSimilar', {
        artist,
        limit: '20',
      });
      const found = await library.match(
        listOf(similarartists?.artist).map(other => ({ artist: other.name })),
      );
      return [
        ...new Set(found.filter(Boolean).map(({ name: other }) => other)),
      ];
    });
    const { longest } = ROTATIONS.high;
    const first =
      (await radio.addOf([name], longest)) ??
      (radio.add(await ownTracks(name), longest) ? name : undefined);
    const played = first ? [first] : [];
    const addNear = async artist => {
      const near = await similar(artist);
      options.signal?.throwIfAborted();
      const recent = played.slice(-RECENT);
      const fresh = near.filter(other => !recent.includes(other));
      return (
        (await radio.addOf(fresh, ROTATIONS.low.longest)) ??
        (await radio.addOf(near, ROTATIONS.low.longest))
      );
    };
    const addNext = async () => {
      // at a dead end, it goes on from an artist before this one
      for (const artist of new Set(played.toReversed())) {
        const next = await addNear(artist);
        if (next) return played.push(next);
        if (!radio.goesOn()) break;
      }
      return 0;
    };
    while (radio.goesOn() && (await addNext()));
    return { name: `Artist radio for ${name}`, tracks: radio.ids };
  };

  return { byPreference, byArtist };
}
