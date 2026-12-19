import { clockFromTimes, lastfmBuckets, lastfmSpan } from './buckets.js';
import { RANKING_SIZE, unitOf } from './model.js';

/** The most pages of 200 the clock reads: the last 2000 scrobbles. */
export const CLOCK_PAGES = 10;

const toNumber = value => {
  const number = Number(value);
  return value !== undefined && value !== '' && Number.isFinite(number)
    ? number
    : undefined;
};

/** The list and its numbers from an answer, such as topartists.artist. */
const listOf = (body, key, item) => {
  const wrapper = body[key];
  const list = wrapper?.[item];
  return {
    items: Array.isArray(list) ? list : list ? [list] : [],
    total: toNumber(wrapper?.['@attr']?.total),
    pages: toNumber(wrapper?.['@attr']?.totalPages) ?? 1,
  };
};

const toItem = (item, withArtist = false) => ({
  name: item.name ?? '',
  ...(withArtist && {
    artist: item.artist?.name ?? item.artist?.['#text'] ?? '',
  }),
  plays: toNumber(item.playcount) ?? 0,
  ...(item.mbid && { mbid: item.mbid }),
});

/** The views of the history, as Last.fm has them. */
export function createLastfm(host) {
  // always a new answer: the plugin keeps its own, for an hour
  const get = (method, params) =>
    host.lastfm.get(method, params, { fresh: true });
  const recent = (user, params) =>
    get('user.getrecenttracks', { user, ...params });

  /** The number of scrobbles from `from` up to `to`. */
  const count = async (user, from, to) => {
    const body = await recent(user, {
      limit: '1',
      ...(from !== undefined && { from: String(from) }),
      ...(to !== undefined && { to: String(to) }),
    });
    return listOf(body, 'recenttracks', 'track').total ?? 0;
  };

  /** As count; that of a range that is over is kept for good. */
  const countKept = async (user, { from, to }, now) => {
    if (to * 1000 >= now) return count(user, from, to);
    const key = `count:lastfm:${user}:${from}:${to}`;
    const kept = await host.storage.get(key).catch(() => undefined);
    if (typeof kept === 'number') return kept;
    const counted = await count(user, from, to);
    await host.storage.set(key, counted).catch(() => {});
    return counted;
  };

  return {
    async overview(user, period, now = Date.now()) {
      const params = {
        user,
        period: {
          week: '7day',
          month: '1month',
          year: '12month',
          all: 'overall',
        }[period],
        limit: String(RANKING_SIZE),
      };
      const span = lastfmSpan(period);
      const to = Math.floor(now / 1000);
      const from = span === undefined ? undefined : to - span;
      const [artists, albums, tracks, scrobbles, previousScrobbles] =
        await Promise.all([
          get('user.gettopartists', params),
          get('user.gettopalbums', params),
          get('user.gettoptracks', params),
          count(user, from),
          span === undefined ? undefined : count(user, from - span, from),
        ]);
      const topArtists = listOf(artists, 'topartists', 'artist');
      const topAlbums = listOf(albums, 'topalbums', 'album');
      const topTracks = listOf(tracks, 'toptracks', 'track');
      return {
        from,
        to,
        scrobbles,
        ...(previousScrobbles !== undefined && { previousScrobbles }),
        artistCount: topArtists.total,
        trackCount: topTracks.total,
        artists: topArtists.items.map(item => toItem(item)),
        albums: topAlbums.items.map(item => toItem(item, true)),
        tracks: topTracks.items.map(item => toItem(item, true)),
      };
    },

    /** A count per bar: Last.fm has no call for that, so one call per bar. */
    async timeline(user, period, now = Date.now()) {
      let since;
      if (period === 'all') {
        const { user: info } = await get('user.getinfo', { user });
        since = toNumber(
          info?.registered?.unixtime ?? info?.registered?.['#text'],
        );
      }
      const ranges = lastfmBuckets(period, new Date(now), since);
      const counts = await Promise.all(
        ranges.map(range => countKept(user, range, now)),
      );
      return {
        unit: unitOf(period),
        buckets: ranges.map((range, i) => ({ ...range, count: counts[i] })),
      };
    },

    /** Only for a week or a month, to keep the calls few. */
    async clock(user, period, now = Date.now()) {
      if (period === 'year' || period === 'all') {
        return { counts: [], unsupported: true };
      }
      const to = Math.floor(now / 1000);
      const params = {
        limit: '200',
        from: String(to - lastfmSpan(period)),
        to: String(to),
      };
      const page = async number =>
        listOf(
          await recent(user, {
            ...params,
            ...(number > 1 && { page: String(number) }),
          }),
          'recenttracks',
          'track',
        );
      const first = await page(1);
      const pages = Math.min(first.pages, CLOCK_PAGES);
      const rest = await Promise.all(
        Array.from({ length: pages - 1 }, (_, i) => page(i + 2)),
      );
      const times = [first, ...rest]
        .flatMap(({ items }) => items)
        // the playing track has no date and is not a scrobble yet
        .filter(item => !item['@attr']?.nowplaying)
        .map(item => toNumber(item.date?.uts))
        .filter(time => time !== undefined);
      return {
        counts: clockFromTimes(times),
        partial: first.pages > CLOCK_PAGES,
        empty: times.length === 0,
      };
    },
  };
}
