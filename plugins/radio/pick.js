/** Picks the music of a radio from the collection. */

/** From so many tracks of the playlist, similar ones are looked up. */
const SEEDS = 5;
/** With fewer, tracks of similar artists are added. */
const ENOUGH = 20;
/** What played this lately is left out, while there is enough else. */
const REMEMBER = 300;

export const shuffle = (list, random = Math.random) => {
  const items = [...list];
  for (let i = items.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [items[i], items[other]] = [items[other], items[i]];
  }
  return items;
};

/** The same tracks, with those of one artist apart where that is possible. */
export const spread = tracks => {
  const left = [...tracks];
  const out = [];
  while (left.length) {
    const last = out.at(-1)?.artist;
    const next = left.findIndex(({ artist }) => artist !== last);
    out.push(...left.splice(Math.max(next, 0), 1));
  }
  return out;
};

const listOf = value => (Array.isArray(value) ? value : value ? [value] : []);

export function createPicker(host, random = Math.random) {
  const { library, lastfm } = host;
  /** The ids that played or were picked, the last ones at the end. */
  let recent = [];
  let albums;

  const remember = ids => {
    recent = [...recent.filter(id => !ids.includes(id)), ...ids].slice(
      -REMEMBER,
    );
  };

  /** At most `max` of these: once each, and not what played lately. */
  const choose = (tracks, max, also = []) => {
    const heard = new Set([...recent, ...also.map(({ id }) => id)]);
    const once = [...new Map(tracks.map(track => [track.id, track])).values()];
    const picked = once.filter(({ id }) => !heard.has(id)).slice(0, max);
    const ids = spread(picked).map(({ id }) => id);
    remember([...also.map(({ id }) => id), ...ids]);
    return ids;
  };

  const ask = async (method, params) => {
    try {
      return await lastfm.get(method, { autocorrect: '1', ...params });
    } catch {
      // Last.fm does not know it
      return {};
    }
  };

  const similarTracks = async seeds => {
    const answers = await Promise.all(
      seeds.map(({ artists, artist, title }) =>
        ask('track.getSimilar', {
          artist: artists?.[0] || artist,
          track: title,
          limit: '200',
        }),
      ),
    );
    const wanted = answers.flatMap(({ similartracks }) =>
      listOf(similartracks?.track).map(({ name, artist }) => ({
        artist: artist?.name,
        track: name,
      })),
    );
    const queries = wanted.filter(({ artist, track }) => artist && track);
    if (!queries.length) return [];
    return (await library.match(queries)).filter(Boolean);
  };

  /** A few tracks each of artists like these, and of these themselves. */
  const similarArtists = async seeds => {
    const names = [...new Set(seeds.map(({ albumArtist }) => albumArtist))];
    const answers = await Promise.all(
      names
        .filter(Boolean)
        .map(artist => ask('artist.getSimilar', { artist, limit: '100' })),
    );
    const similar = answers.flatMap(({ similarartists }) =>
      listOf(similarartists?.artist).map(({ name }) => ({ artist: name })),
    );
    const known = (await library.match(similar)).filter(Boolean);
    const artists = shuffle(
      [...new Set([...names, ...known.map(({ name }) => name)])],
      random,
    ).slice(0, 25);
    const found = await Promise.all(
      artists.map(async artist => {
        const own = shuffle(await library.albums(artist), random).slice(0, 2);
        const lists = await Promise.all(
          own.map(album => library.tracks(album.artist, album.name)),
        );
        return shuffle(lists.flat(), random).slice(0, 3);
      }),
    );
    return shuffle(found.flat(), random);
  };

  const sameDecade = async (tracks, max) => {
    const year =
      tracks.findLast(track => track.year)?.year ?? new Date().getFullYear();
    const decade = Math.floor(year / 10) * 10;
    albums ??= await library.albums();
    const from = shuffle(
      albums.filter(
        album =>
          album.artist && album.year >= decade && album.year < decade + 10,
      ),
      random,
    ).slice(0, max);
    const lists = await Promise.all(
      from.map(album => library.tracks(album.artist, album.name)),
    );
    // two of each album at most
    const found = lists.flatMap(list => shuffle(list, random).slice(0, 2));
    return { decade, ids: choose(shuffle(found, random), max, tracks) };
  };

  return {
    forget: () => (albums = undefined),
    sameDecade,
    async similar(tracks, max) {
      if (!lastfm.available) return (await sameDecade(tracks, max)).ids;
      const seeds = shuffle(tracks, random).slice(0, SEEDS);
      let found = shuffle(await similarTracks(seeds), random);
      if (found.length < Math.max(ENOUGH, max)) {
        found = [...found, ...(await similarArtists(seeds))];
      }
      return choose(found, max, tracks);
    },
  };
}
