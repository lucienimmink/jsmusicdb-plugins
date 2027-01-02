import { clockFromUTC } from './buckets.js';
import { RANKING_SIZE, unitOf } from './model.js';

const RANGE = { week: 'week', month: 'month', year: 'year', all: 'all_time' };

/** Answers are kept for a minute, so the views of one page share them. */
const SHARED_FOR = 60_000;

const sum = activity =>
  activity.reduce((total, entry) => total + entry.listen_count, 0);

/** The entries of the activity that start from `from` up to `to`. */
const within = (activity, from, to) =>
  activity.filter(
    entry =>
      (from === undefined || entry.from_ts >= from) &&
      (to === undefined || entry.from_ts < to),
  );

export const countListens = (activity = [], from, to) =>
  sum(within(activity, from, to));

/**
 * Listening activity covers the period before too. Its listens are those
 * from as long before the period as the period lasts; none when the answer
 * has nothing from before.
 */
export const countPreviousListens = (activity = [], from, to) => {
  if (from === undefined || to === undefined) return undefined;
  const before = within(activity, from - (to - from), from);
  return before.length ? sum(before) : undefined;
};

/** The views of the history, as ListenBrainz has them: worked out daily. */
export function createListenbrainz(host) {
  const shared = new Map();

  const get = (path, params) => {
    const key = `${path}?${new URLSearchParams(params)}`;
    const hit = shared.get(key);
    if (hit && Date.now() - hit.at < SHARED_FOR) return hit.answer;
    const answer = host.scrobbling.read('listenbrainz', path, params);
    shared.set(key, { at: Date.now(), answer });
    answer.catch(() => shared.delete(key));
    return answer;
  };

  const stats = async (user, stat, period, count = true) => {
    const body = await get(`/stats/user/${encodeURIComponent(user)}/${stat}`, {
      range: RANGE[period],
      ...(count && { count: String(RANKING_SIZE) }),
    });
    return body?.payload;
  };

  return {
    /** Forgets the shared answers, for Try again. */
    clear: () => shared.clear(),

    async overview(user, period) {
      const [artists, releases, recordings, activity] = await Promise.all([
        stats(user, 'artists', period),
        stats(user, 'releases', period),
        stats(user, 'recordings', period),
        stats(user, 'listening-activity', period, false),
      ]);
      if (!artists && !releases && !recordings) {
        return { artists: [], albums: [], tracks: [], empty: true };
      }
      const from = artists?.from_ts ?? releases?.from_ts ?? recordings?.from_ts;
      const to = artists?.to_ts ?? releases?.to_ts ?? recordings?.to_ts;
      const listens = activity?.listening_activity;
      const previousScrobbles =
        period === 'all' ? undefined : countPreviousListens(listens, from, to);
      return {
        from,
        to,
        scrobbles: listens ? countListens(listens, from, to) : undefined,
        ...(previousScrobbles !== undefined && { previousScrobbles }),
        artistCount: artists?.total_artist_count,
        trackCount: recordings?.total_recording_count,
        artists: (artists?.artists ?? []).map(artist => ({
          name: artist.artist_name,
          plays: artist.listen_count,
          ...(artist.artist_mbid && { mbid: artist.artist_mbid }),
        })),
        albums: (releases?.releases ?? []).map(release => ({
          name: release.release_name,
          artist: release.artist_name,
          plays: release.listen_count,
          ...(release.release_mbid && { mbid: release.release_mbid }),
        })),
        tracks: (recordings?.recordings ?? []).map(recording => ({
          name: recording.track_name,
          artist: recording.artist_name,
          ...(recording.release_name && { album: recording.release_name }),
          plays: recording.listen_count,
          ...(recording.release_mbid && { mbid: recording.release_mbid }),
        })),
      };
    },

    /** The bars ListenBrainz gives, in UTC: only those of the period. */
    async timeline(user, period) {
      const [activity, range] = await Promise.all([
        stats(user, 'listening-activity', period, false),
        stats(user, 'artists', period),
      ]);
      const from = range?.from_ts ?? activity?.from_ts;
      const to = range?.to_ts ?? activity?.to_ts;
      return {
        unit: unitOf(period),
        utc: true,
        buckets: within(activity?.listening_activity ?? [], from, to).map(
          ({ from_ts, to_ts, listen_count }) => ({
            from: from_ts,
            to: to_ts,
            count: listen_count,
          }),
        ),
      };
    },

    async clock(user, period, offset = new Date().getTimezoneOffset()) {
      const daily = await stats(user, 'daily-activity', period, false);
      if (!daily?.daily_activity) return { counts: [], empty: true };
      const counts = clockFromUTC(daily.daily_activity, offset);
      return { counts, empty: counts.flat().every(count => count === 0) };
    },
  };
}
