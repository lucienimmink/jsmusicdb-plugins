/**
 * Last.fm: the service the app scrobbles to, loves tracks on and reads the
 * last listens from. The app signs the calls with its own key and secret, as
 * a plugin never sees those. See README.md.
 */

/** Last.fm takes at most 50 scrobbles a call, and ignores older ones. */
const BATCH = 50;
const MAX_AGE = 14 * 24 * 60 * 60;
/** Last.fm's error for a user name and password that do not match. */
const NO_MATCH = 4;

/** The fields of a track, for a call about one, or the `index`th of many. */
const fields = (track, index) => {
  const at = index === undefined ? '' : `[${index}]`;
  return {
    [`artist${at}`]: track.artist,
    [`track${at}`]: track.title,
    ...(track.album && { [`album${at}`]: track.album }),
    ...(track.duration && {
      [`duration${at}`]: String(Math.round(track.duration)),
    }),
  };
};

/** Last.fm keeps hearts under the artist of the album. */
const heart = track => ({
  artist: track.albumArtist || track.artist,
  track: track.title,
});

const toListen = track => ({
  artist: track.artist?.name ?? track.artist?.['#text'] ?? '',
  title: track.name ?? '',
  album: track.album?.['#text'] ?? '',
  mbid: track.album?.mbid || undefined,
  loved: track.loved === '1',
  listenedAt: Number(track.date?.uts ?? 0),
});

export function activate(host) {
  const call = (method, { data }, params) =>
    host.lastfm.call(method, { ...params, sk: data.sessionKey });

  host.scrobbling.define({
    batch: BATCH,
    maxAge: MAX_AGE,

    link: {
      description:
        'Sign in with your Last.fm account. Your password only goes to Last.fm and is not kept.',
      fields: [
        { key: 'username', label: 'User name', autocomplete: 'username' },
        {
          key: 'password',
          label: 'Password',
          type: 'password',
          autocomplete: 'current-password',
        },
      ],
      async check({ username, password }) {
        try {
          const { session } = await host.lastfm.call('auth.getMobileSession', {
            username: username.trim(),
            password,
          });
          return { user: session.name, data: { sessionKey: session.key } };
        } catch (error) {
          if (error.code !== NO_MATCH) throw error;
          throw new Error('That user name and password do not match.');
        }
      },
    },

    async scrobble(plays, account) {
      const params = {};
      plays.forEach(({ track, scrobbledAt }, index) =>
        Object.assign(params, fields(track, index), {
          [`timestamp[${index}]`]: String(scrobbledAt),
        }),
      );
      const { scrobbles } = await call('track.scrobble', account, params);
      const counts = scrobbles?.['@attr'];
      return {
        accepted: Number(counts?.accepted ?? plays.length),
        ignored: Number(counts?.ignored ?? 0),
      };
    },

    async nowPlaying(track, account) {
      await call('track.updateNowPlaying', account, fields(track));
    },

    async love(track, loved, account) {
      await call(loved ? 'track.love' : 'track.unlove', account, heart(track));
    },

    async isLoved(track, { user }) {
      const { track: found } = await host.lastfm.get(
        'track.getInfo',
        { ...heart(track), username: user },
        { fresh: true },
      );
      return found?.userloved === '1';
    },

    async recent(limit, { user }) {
      // the track that plays now counts too, so ask for one more
      const { recenttracks } = await host.lastfm.get(
        'user.getRecentTracks',
        { user, limit: String(limit + 1), extended: '1' },
        { fresh: true },
      );
      // one listen comes without a list
      return [recenttracks?.track ?? []]
        .flat()
        .filter(track => track['@attr']?.nowplaying !== 'true')
        .map(toListen)
        .slice(0, limit);
    },
  });
}
