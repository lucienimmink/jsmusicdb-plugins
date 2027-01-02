/** The albums that were played a lot, but not lately. */
const KEPT = 'albums';
/** How many of the most played albums are looked at. */
const TOP = 1000;
/** The rankings are read again after a week. */
const FRESH = 7 * 86_400_000;

const plain = text =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    // "(Deluxe Edition)" is the same album
    .replace(/\s*[([].*?[)\]]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const keyOf = ({ artist, album }) => `${plain(artist)}\n${plain(album)}`;

/** Those of all time that are not among the recent ones, once each. */
export const notRecent = (all, recent) => {
  const seen = new Set(recent.map(keyOf));
  return all.filter(album => {
    const key = keyOf(album);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** So many of them, others each day, and the same all day. */
export const ofTheDay = (albums, count, now) => {
  if (!albums.length) return [];
  const day = Math.floor(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000,
  );
  const start = (day * count) % albums.length;
  return [...albums.slice(start), ...albums.slice(0, start)].slice(0, count);
};

const listOf = value => (Array.isArray(value) ? value : value ? [value] : []);

export function createForgotten(host) {
  const linked = id => host.accounts.linked.includes(id);
  const services = {
    async lastfm(user) {
      const top = async period => {
        const { topalbums } = await host.lastfm.get(
          'user.getTopAlbums',
          { user, period, limit: String(TOP) },
          { fresh: true },
        );
        return listOf(topalbums?.album).map(({ name, artist, playcount }) => ({
          artist: artist?.name,
          album: name,
          plays: Number(playcount) || 0,
        }));
      };
      return Promise.all([top('overall'), top('12month')]);
    },
    async listenbrainz(user) {
      const top = async range => {
        const answer = await host.scrobbling.read(
          'listenbrainz',
          `/stats/user/${encodeURIComponent(user)}/releases`,
          { range, count: String(TOP) },
        );
        return (answer?.payload?.releases ?? []).map(release => ({
          artist: release.artist_name,
          album: release.release_name,
          plays: release.listen_count,
        }));
      };
      // its `year` is the last calendar year
      const [all, year, thisYear] = await Promise.all(
        ['all_time', 'year', 'this_year'].map(top),
      );
      return [all, [...year, ...thisYear]];
    },
  };

  const candidates = async now => {
    const name =
      linked('lastfm') && host.lastfm.available
        ? 'lastfm'
        : linked('listenbrainz')
          ? 'listenbrainz'
          : undefined;
    const user = name && (await host.accounts.user(name));
    if (!user) return [];
    const of = `${name}:${user}`;
    const kept = await host.storage.get(KEPT);
    if (kept?.of === of && now.getTime() - kept.at < FRESH) return kept.albums;
    const albums = notRecent(...(await services[name](user)));
    await host.storage.set(KEPT, { of, at: now.getTime(), albums });
    return albums;
  };

  return {
    async today(now, { count, plays }) {
      const often = (await candidates(now)).filter(
        album => album.artist && album.album && album.plays >= plays,
      );
      const owned = await host.library.match(
        often.map(({ artist, album }) => ({ artist, album })),
      );
      const found = often.flatMap((album, i) =>
        owned[i] ? [{ ...owned[i], plays: album.plays }] : [],
      );
      return ofTheDay(found, count, now);
    },
  };
}
