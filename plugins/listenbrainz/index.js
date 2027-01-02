/**
 * ListenBrainz: the service the app sends listens to, loves tracks on and
 * reads the last listens from, with the user's own token. See README.md.
 */
const API = 'https://api.listenbrainz.org/1';
/** ListenBrainz takes at most this many listens a call. */
const BATCH = 1000;
const TIMEOUT = 20_000;
/**
 * What other plugins may read: what ListenBrainz tells anyone, which is a user's
 * statistics, listens and the playlists made for them, and a public playlist.
 */
const PUBLIC =
  /^\/1\/(stats\/user\/[^/]+\/[a-z-]+|user\/[^/]+\/(listens|playlists\/createdfor)|playlist\/[\da-f-]{36})$/;

/** An error the app does not try again after: what was sent is not wanted. */
const refused = message => Object.assign(new Error(message), { refused: true });

export function activate(host) {
  const request = async (path, token, body) => {
    const response = await fetch(`${API}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token && { Authorization: `Token ${token}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.any([host.signal, AbortSignal.timeout(TIMEOUT)]),
    });
    // its statistics are worked out once a day: none yet for a new account
    if (response.status === 204) return undefined;
    if (response.ok) return response.json();
    const message = `ListenBrainz answered ${response.status}: ${await response.text()}`;
    throw response.status === 400 ? refused(message) : new Error(message);
  };

  const metadata = track => ({
    artist_name: track.artist,
    track_name: track.title,
    ...(track.album && { release_name: track.album }),
    additional_info: {
      submission_client: 'JSMusicDB',
      submission_client_version: host.apiVersion,
      ...(track.duration && {
        duration_ms: Math.round(track.duration * 1000),
      }),
      ...(track.recordingMbid && { recording_mbid: track.recordingMbid }),
      ...(track.mbid && { release_mbid: track.mbid }),
      ...(track.artistMbids?.length && { artist_mbids: track.artistMbids }),
    },
  });

  /** ListenBrainz keeps hearts with a recording of MusicBrainz. */
  const recordingOf = async (track, token) => {
    if (track.recordingMbid) return track.recordingMbid;
    const query = new URLSearchParams({
      artist_name: track.artist,
      recording_name: track.title,
      ...(track.album && { release_name: track.album }),
    });
    const found = await request(`/metadata/lookup/?${query}`, token);
    if (found.recording_mbid) return found.recording_mbid;
    throw refused(`MusicBrainz does not know ${track.artist} - ${track.title}`);
  };

  host.scrobbling.define({
    batch: BATCH,

    link: {
      description:
        'Paste your user token. It is on the settings page of ListenBrainz.',
      page: {
        title: 'Open your ListenBrainz settings',
        url: 'https://listenbrainz.org/settings/',
      },
      fields: [{ key: 'token', label: 'User token', type: 'password' }],
      async check(values) {
        const token = values.token.trim();
        const { valid, user_name: user } = await request(
          '/validate-token',
          token,
        );
        if (!valid || !user) {
          throw new Error('ListenBrainz does not know this token.');
        }
        return { user, data: { token } };
      },
    },

    async scrobble(plays, { data }, { late }) {
      await request('/submit-listens', data.token, {
        // what ListenBrainz asks for listens that are sent later
        listen_type: late || plays.length > 1 ? 'import' : 'single',
        payload: plays.map(({ track, scrobbledAt }) => ({
          listened_at: scrobbledAt,
          track_metadata: metadata(track),
        })),
      });
    },

    async nowPlaying(track, { data }) {
      await request('/submit-listens', data.token, {
        listen_type: 'playing_now',
        payload: [{ track_metadata: metadata(track) }],
      });
    },

    async love(track, loved, { data }) {
      await request('/feedback/recording-feedback', data.token, {
        recording_mbid: await recordingOf(track, data.token),
        score: loved ? 1 : 0,
      });
    },

    /** Without the token, so never more than anyone can read. */
    async read(path, params) {
      const url = new URL(`${API}${path}`);
      if (
        !path.startsWith('/') ||
        url.search ||
        url.hash ||
        !PUBLIC.test(url.pathname)
      ) {
        throw new Error(
          'ListenBrainz reads take a path such as /stats/user/{name}/artists',
        );
      }
      const query = new URLSearchParams(params).toString();
      return request(query ? `${path}?${query}` : path);
    },

    async recent(limit, { user, data }) {
      const { payload } = await request(
        `/user/${encodeURIComponent(user)}/listens?count=${limit}`,
        data.token,
      );
      return (payload?.listens ?? []).map(
        ({ listened_at: listenedAt, track_metadata: meta }) => ({
          artist: meta.artist_name,
          title: meta.track_name,
          album: meta.release_name ?? '',
          mbid:
            meta.mbid_mapping?.release_mbid ||
            meta.mbid_mapping?.caa_release_mbid ||
            undefined,
          listenedAt,
        }),
      );
    },
  });
}
