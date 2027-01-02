/** The listens of one day in earlier years, from Last.fm or ListenBrainz. */
const YEARS = 15;
/** The most listens of a day that are read. */
const LIMIT = 200;
const KEPT = 'day';

const seconds = date => Math.floor(date.getTime() / 1000);

/** The same day so many years earlier; none for 29 February in most. */
export const earlier = (now, years) => {
  const from = new Date(
    now.getFullYear() - years,
    now.getMonth(),
    now.getDate(),
  );
  if (from.getMonth() !== now.getMonth()) return undefined;
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: seconds(from), to: seconds(to) };
};

/** The album that was played most, and the first of those by time. */
export const topAlbum = listens => {
  const albums = new Map();
  for (const { artist, album } of listens) {
    if (!artist || !album) continue;
    const key = `${artist}\n${album}`.toLowerCase();
    const known = albums.get(key) ?? { artist, album, plays: 0 };
    known.plays++;
    albums.set(key, known);
  }
  return [...albums.values()].sort((a, b) => b.plays - a.plays)[0];
};

const listOf = value => (Array.isArray(value) ? value : value ? [value] : []);

export function createDays(host) {
  const linked = id => host.accounts.linked.includes(id);
  const lastfm = async (user, { from, to }) => {
    const { recenttracks } = await host.lastfm.get('user.getRecentTracks', {
      user,
      from: String(from),
      to: String(to - 1),
      limit: String(LIMIT),
    });
    return listOf(recenttracks?.track)
      .filter(track => !track['@attr']?.nowplaying)
      .map(({ artist, album }) => ({
        artist: artist?.['#text'] ?? artist?.name,
        album: album?.['#text'],
      }));
  };
  const listenbrainz = async (user, { from, to }) => {
    const answer = await host.scrobbling.read(
      'listenbrainz',
      `/user/${encodeURIComponent(user)}/listens`,
      { max_ts: String(to), count: String(LIMIT) },
    );
    return (answer?.payload?.listens ?? [])
      .filter(({ listened_at }) => listened_at >= from)
      .map(({ track_metadata: { artist_name, release_name } }) => ({
        artist: artist_name,
        album: release_name,
      }));
  };

  /** Where the listens are, with the user's name. */
  const service = async () => {
    if (linked('lastfm') && host.lastfm.available) {
      return { name: 'lastfm', read: lastfm };
    }
    return linked('listenbrainz')
      ? { name: 'listenbrainz', read: listenbrainz }
      : undefined;
  };

  /** The days that had listens, the last year first. Read once a day. */
  return {
    async read(now) {
      const from = await service();
      const user = from && (await host.accounts.user(from.name));
      if (!user) return [];
      const today = `${from.name}:${user}:${now.toDateString()}`;
      let kept = await host.storage.get(KEPT);
      if (kept?.today !== today) {
        const ranges = Array.from({ length: YEARS }, (_, i) => ({
          years: i + 1,
          range: earlier(now, i + 1),
        })).filter(({ range }) => range);
        const days = await Promise.all(
          ranges.map(async ({ years, range }) => {
            const listens = await from.read(user, range);
            const top = topAlbum(listens);
            return top ? [{ years, scrobbles: listens.length, top }] : [];
          }),
        );
        kept = { today, days: days.flat() };
        await host.storage.set(KEPT, kept);
      }
      // the collection can change: looked up each time
      const owned = await host.library.match(
        kept.days.map(({ top: { artist, album } }) => ({ artist, album })),
      );
      return kept.days.map((day, i) => ({
        ...day,
        top: { ...day.top, path: owned[i]?.path },
      }));
    },
  };
}
