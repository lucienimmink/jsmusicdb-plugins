/**
 * Libre.fm: the service the app scrobbles to, loves tracks on and reads the
 * last listens from. It speaks the language of Last.fm, without a key or a
 * secret: any of the right length will do. See README.md.
 */
const API = 'https://libre.fm/2.0/';
const KEY = 'jsmusicdbjsmusicdbjsmusicdbjsmus';
const BATCH = 50;
const TIMEOUT = 20_000;

/** Errors about the call itself, which stay when it is sent again: invalid
 *  parameters and an invalid resource. */
const REFUSED = [6, 7];
/** The token was not allowed yet, or is not known. */
const NOT_ALLOWED = [4, 14];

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

const toListen = track => ({
  artist: track.artist?.name ?? track.artist?.['#text'] ?? '',
  title: track.name ?? '',
  album: track.album?.['#text'] ?? '',
  mbid: track.album?.mbid || undefined,
  listenedAt: Number(track.date?.uts ?? 0),
});

export function activate(host) {
  const request = async (method, params, post = false) => {
    const query = new URLSearchParams({
      ...params,
      method,
      api_key: KEY,
      api_sig: KEY,
      format: 'json',
    });
    // a plain form: the browser does not ask permission for it first
    const response = await fetch(post ? API : `${API}?${query}`, {
      ...(post && { method: 'POST', body: query }),
      signal: AbortSignal.any([host.signal, AbortSignal.timeout(TIMEOUT)]),
    });
    const text = await response.text();
    let answer;
    try {
      answer = JSON.parse(text);
    } catch {
      // not JSON: the status says whether it worked
    }
    if (response.ok && !answer?.error) return answer ?? {};
    const code = Number(answer?.error) || undefined;
    throw Object.assign(
      new Error(
        `Libre.fm ${method} failed: ${answer?.message ?? response.status}`,
      ),
      { code, ...(REFUSED.includes(code) && { refused: true }) },
    );
  };
  const call = (method, { data }, params) =>
    request(method, { ...params, sk: data.sessionKey }, true);

  const allow = token => ({
    description:
      'Allow JSMusicDB on Libre.fm, in the page that opens. Then come back here.',
    page: {
      title: 'Allow JSMusicDB on Libre.fm',
      url: `https://libre.fm/api/auth/?${new URLSearchParams({ api_key: KEY, token })}`,
    },
    submit: 'I have allowed it',
    async check() {
      try {
        const { session } = await request('auth.getSession', { token });
        return { user: session.name, data: { sessionKey: session.key } };
      } catch (error) {
        if (!NOT_ALLOWED.includes(error.code)) throw error;
        throw new Error('Libre.fm says that JSMusicDB is not allowed yet.');
      }
    },
  });

  host.scrobbling.define({
    batch: BATCH,

    link: {
      description:
        'You sign in on the site of Libre.fm, and allow JSMusicDB there.',
      submit: 'Continue',
      async check() {
        const { token } = await request('auth.getToken');
        if (!token) throw new Error('Libre.fm did not answer with a token.');
        return { next: allow(String(token)) };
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
      const counts = scrobbles?.['@attr'] ?? scrobbles;
      return {
        accepted: Number(counts?.accepted ?? plays.length),
        ignored: Number(counts?.ignored ?? 0),
      };
    },

    async nowPlaying(track, account) {
      await call('track.updateNowPlaying', account, fields(track));
    },

    async love(track, loved, account) {
      await call(loved ? 'track.love' : 'track.unlove', account, {
        artist: track.artist,
        track: track.title,
      });
    },

    async recent(limit, { user }) {
      const { recenttracks } = await request('user.getRecentTracks', {
        user,
        limit: String(limit + 1),
      });
      // one listen comes without a list
      return [recenttracks?.track ?? []]
        .flat()
        .filter(track => track['@attr']?.nowplaying !== 'true')
        .map(toListen)
        .slice(0, limit);
    },
  });
}
