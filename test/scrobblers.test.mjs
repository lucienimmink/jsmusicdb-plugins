import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { activate as lastfm } from '../plugins/lastfm/index.js';
import { activate as librefm } from '../plugins/librefm/index.js';
import { activate as listenbrainz } from '../plugins/listenbrainz/index.js';
import { activate as pano } from '../plugins/pano-scrobbler/index.js';
import { activate as pleroma } from '../plugins/pleroma/index.js';
import { activate as tealfm } from '../plugins/tealfm/index.js';
import { fit, playKey, playView } from '../plugins/tealfm/records.js';
import { fakeHost } from './fake-host.mjs';

const NOW = 1_765_700_000; // seconds

const track = {
  artist: 'Nightwish feat. Troy',
  artists: ['Nightwish', 'Troy'],
  albumArtist: 'Nightwish',
  title: 'Élan',
  album: 'Endless Forms',
  duration: 283.4,
};
const play = { track, scrobbledAt: NOW };

const send = async (_, plays) => ({ accepted: plays.length, ignored: 0 });

/** The scrobbler a plugin adds. */
const start = (activate, options = {}) => {
  const host = fakeHost({ send, ...options });
  activate(host);
  return { host, scrobbler: host.calls.scrobbler };
};

/** An account as the app gives it, which keeps what `update` gives. */
const accountOf = (user, data) => {
  const account = {
    user,
    data,
    kept: data,
    update: async change => (account.kept = await change({ ...account.kept })),
  };
  return account;
};

/** What was asked of the network, and the answers to it, in order. */
let asked;
let answers;
const answer = (body, status = 200) => answers.push({ body, status });

beforeEach(() => {
  asked = [];
  answers = [];
  mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const { method = 'GET', headers = {}, body } = init;
    asked.push({
      url: String(url),
      method,
      headers,
      body:
        body instanceof URLSearchParams
          ? Object.fromEntries(body)
          : body && JSON.parse(body),
    });
    const next = answers.shift();
    if (!next) throw new Error(`No answer for ${url}`);
    return new Response(JSON.stringify(next.body), { status: next.status });
  });
});
afterEach(() => {
  mock.restoreAll();
  assert.equal(answers.length, 0, 'every answer was asked for');
});

describe('Last.fm', () => {
  const account = accountOf('someone', { sessionKey: 'key' });

  it('links with a user name and password', async () => {
    const { host, scrobbler } = start(lastfm, {
      lastfmCall: async () => ({ session: { name: 'Someone', key: 'key' } }),
    });
    assert.deepEqual(
      await scrobbler.link.check({ username: ' someone ', password: ' p ' }),
      { user: 'Someone', data: { sessionKey: 'key' } },
    );
    assert.deepEqual(host.calls.lastfmCalls, [
      {
        method: 'auth.getMobileSession',
        params: { username: 'someone', password: ' p ' },
      },
    ]);
  });

  it('says when the password is wrong', async () => {
    const { scrobbler } = start(lastfm, {
      lastfmCall: async () => {
        throw Object.assign(new Error('Authentication Failed'), { code: 4 });
      },
    });
    await assert.rejects(
      scrobbler.link.check({ username: 'a', password: 'b' }),
      /do not match/,
    );
  });

  it('scrobbles plays and tells how many were taken', async () => {
    const { host, scrobbler } = start(lastfm, {
      lastfmCall: async () => ({
        scrobbles: { '@attr': { accepted: 1, ignored: 1 } },
      }),
    });
    const bare = { ...track, album: '', duration: 0 };
    assert.deepEqual(
      await scrobbler.scrobble(
        [play, { track: bare, scrobbledAt: NOW + 1 }],
        account,
        { late: true },
      ),
      { accepted: 1, ignored: 1 },
    );
    assert.deepEqual(host.calls.lastfmCalls[0], {
      method: 'track.scrobble',
      params: {
        sk: 'key',
        'artist[0]': 'Nightwish feat. Troy',
        'track[0]': 'Élan',
        'album[0]': 'Endless Forms',
        'duration[0]': '283',
        'timestamp[0]': String(NOW),
        'artist[1]': 'Nightwish feat. Troy',
        'track[1]': 'Élan',
        'timestamp[1]': String(NOW + 1),
      },
    });
  });

  it('keeps and reads hearts under the artist of the album', async () => {
    const { host, scrobbler } = start(lastfm, {
      lastfmCall: async () => ({}),
      lastfm: async () => ({ track: { userloved: '1' } }),
    });
    await scrobbler.love(track, true, account);
    await scrobbler.love(track, false, account);
    assert.deepEqual(
      host.calls.lastfmCalls.map(({ method, params }) => [
        method,
        params.artist,
      ]),
      [
        ['track.love', 'Nightwish'],
        ['track.unlove', 'Nightwish'],
      ],
    );
    assert.equal(await scrobbler.isLoved(track, account), true);
    assert.equal(host.calls.lastfm[0].params.artist, 'Nightwish');
  });

  it('reads the last listens without what plays now', async () => {
    const { scrobbler } = start(lastfm, {
      lastfm: async () => ({
        recenttracks: {
          track: [
            { name: 'Now', '@attr': { nowplaying: 'true' } },
            {
              name: 'One',
              artist: { name: 'A' },
              album: { '#text': 'B', mbid: '' },
              loved: '1',
              date: { uts: '12' },
            },
          ],
        },
      }),
    });
    assert.deepEqual(await scrobbler.recent(5, account), [
      {
        artist: 'A',
        title: 'One',
        album: 'B',
        mbid: undefined,
        loved: true,
        listenedAt: 12,
      },
    ]);
  });
});

describe('ListenBrainz', () => {
  const account = accountOf('some one', { token: 'secret' });

  it('links with a token, and refuses a wrong one', async () => {
    const { scrobbler } = start(listenbrainz);
    answer({ valid: true, user_name: 'someone' });
    assert.deepEqual(await scrobbler.link.check({ token: ' secret ' }), {
      user: 'someone',
      data: { token: 'secret' },
    });
    assert.equal(asked[0].headers.Authorization, 'Token secret');
    answer({ valid: false });
    await assert.rejects(scrobbler.link.check({ token: 'x' }), /know/);
  });

  it('reads for other plugins what anyone can read, without the token', async () => {
    const { scrobbler } = start(listenbrainz);
    answer({ payload: {} });
    const stats = '/stats/user/a%2Fb/artists';
    assert.deepEqual(await scrobbler.read(stats, { range: 'week' }), {
      payload: {},
    });
    assert.equal(
      asked[0].url,
      'https://api.listenbrainz.org/1/stats/user/a%2Fb/artists?range=week',
    );
    assert.equal('Authorization' in asked[0].headers, false);
    answer(undefined, 204);
    assert.equal(
      await scrobbler.read('/stats/user/new/artists', {}),
      undefined,
    );
  });

  it('refuses to read anything else', async () => {
    const { scrobbler } = start(listenbrainz);
    for (const path of [
      '/validate-token',
      '/stats/user/../../validate-token',
      '/stats/user/name/artists?range=week',
      '/stats/user/name',
      '.evil.example/1/stats/user/name/artists',
      '@evil.example/1/stats/user/name/artists',
    ]) {
      await assert.rejects(scrobbler.read(path, {}));
    }
    assert.equal(asked.length, 0);
  });

  it('sends a listen, later ones as an import, and what plays now', async () => {
    const { scrobbler } = start(listenbrainz);
    for (let i = 0; i < 3; i++) answer({ status: 'ok' });
    await scrobbler.scrobble([play], account, { late: false });
    await scrobbler.scrobble([play], account, { late: true });
    await scrobbler.nowPlaying({ ...track, mbid: 'release' }, account);
    assert.deepEqual(
      asked.map(({ body }) => body.listen_type),
      ['single', 'import', 'playing_now'],
    );
    assert.deepEqual(asked[0].body.payload, [
      {
        listened_at: NOW,
        track_metadata: {
          artist_name: 'Nightwish feat. Troy',
          track_name: 'Élan',
          release_name: 'Endless Forms',
          additional_info: {
            submission_client: 'JSMusicDB',
            submission_client_version: '6.0.0',
            duration_ms: 283_400,
          },
        },
      },
    ]);
    const [now] = asked[2].body.payload;
    assert.equal('listened_at' in now, false);
    assert.equal(now.track_metadata.additional_info.release_mbid, 'release');
  });

  it('says which errors stay', async () => {
    const { scrobbler } = start(listenbrainz);
    answer({ error: 'bad' }, 400);
    answer({ error: 'down' }, 503);
    const sent = () => scrobbler.scrobble([play], account, { late: false });
    await assert.rejects(sent, { refused: true });
    await assert.rejects(sent, error => !error.refused);
  });

  it('finds the recording to love, unless the track has it', async () => {
    const { scrobbler } = start(listenbrainz);
    answer({ recording_mbid: 'found' });
    answer({ status: 'ok' });
    await scrobbler.love(track, true, account);
    assert.deepEqual(asked[1].body, { recording_mbid: 'found', score: 1 });
    answer({ status: 'ok' });
    await scrobbler.love({ ...track, recordingMbid: 'own' }, false, account);
    assert.deepEqual(asked[2].body, { recording_mbid: 'own', score: 0 });
    answer({});
    await assert.rejects(scrobbler.love(track, true, account), {
      refused: true,
    });
  });

  it('reads the last listens', async () => {
    const { scrobbler } = start(listenbrainz);
    answer({
      payload: {
        listens: [
          {
            listened_at: 12,
            track_metadata: {
              artist_name: 'A',
              track_name: 'One',
              mbid_mapping: { caa_release_mbid: 'art' },
            },
          },
        ],
      },
    });
    assert.deepEqual(await scrobbler.recent(5, account), [
      { artist: 'A', title: 'One', album: '', mbid: 'art', listenedAt: 12 },
    ]);
    assert.match(asked[0].url, /\/user\/some%20one\/listens\?count=5$/);
  });
});

describe('Libre.fm', () => {
  const account = accountOf('someone', { sessionKey: 'key' });

  it('links in two steps, the first of which asks for a token', async () => {
    const { scrobbler } = start(librefm);
    answer({ token: 'abc' });
    const { next } = await scrobbler.link.check({});
    assert.match(
      next.page.url,
      /^https:\/\/libre\.fm\/api\/auth\/\?.*token=abc/,
    );
    answer({ error: 14, message: 'Not authorised' });
    await assert.rejects(next.check({}), /not allowed yet/);
    answer({ session: { name: 'someone', key: 'key' } });
    assert.deepEqual(await next.check({}), {
      user: 'someone',
      data: { sessionKey: 'key' },
    });
  });

  it('scrobbles with a plain form and a key of 32 characters', async () => {
    const { scrobbler } = start(librefm);
    answer({ scrobbles: { '@attr': { accepted: 1, ignored: 0 } } });
    await scrobbler.scrobble([play], account, { late: false });
    const [{ method, headers, body }] = asked;
    assert.equal(method, 'POST');
    assert.deepEqual(headers, {});
    assert.equal(body.api_key.length, 32);
    assert.equal(body.api_sig.length, 32);
    assert.equal(body.sk, 'key');
    assert.equal(body['timestamp[0]'], String(NOW));
  });

  it('says which errors stay', async () => {
    const { scrobbler } = start(librefm);
    answer({ error: 6, message: 'Invalid parameters' });
    answer({ error: 9, message: 'Invalid session' });
    const sent = () => scrobbler.scrobble([play], account, { late: false });
    await assert.rejects(sent, { refused: true });
    await assert.rejects(sent, error => !error.refused);
  });

  it('reads one listen, which comes without a list', async () => {
    const { scrobbler } = start(librefm);
    answer({
      recenttracks: {
        track: { name: 'One', artist: { '#text': 'A' }, date: { uts: '12' } },
      },
    });
    const [listen] = await scrobbler.recent(5, account);
    assert.deepEqual([listen.artist, listen.listenedAt], ['A', 12]);
  });
});

describe('teal.fm', () => {
  const data = {
    did: 'did:plc:me',
    pds: 'https://pds.example',
    accessJwt: 'old',
    refreshJwt: 'refresh',
  };

  it('links on the server of the account', async () => {
    const { scrobbler } = start(tealfm);
    answer({ did: 'did:plc:me' });
    answer({
      service: [
        { id: '#atproto_pds', serviceEndpoint: 'https://pds.example/' },
      ],
    });
    answer({ handle: 'me.example', accessJwt: 'old', refreshJwt: 'refresh' });
    assert.deepEqual(
      await scrobbler.link.check({ handle: '@Me.Example', password: 'app' }),
      { user: 'me.example', data },
    );
    assert.deepEqual(asked[2], {
      url: 'https://pds.example/xrpc/com.atproto.server.createSession',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { identifier: 'did:plc:me', password: 'app' },
    });
  });

  it('writes a play, which has the same key when it is sent again', async () => {
    const { scrobbler } = start(tealfm);
    const account = accountOf('me', data);
    answer({});
    answer({});
    await scrobbler.scrobble([play], account, { late: false });
    await scrobbler.scrobble([play], account, { late: true });
    const [first, second] = asked.map(({ body }) => body);
    assert.deepEqual(first, second);
    assert.match(first.rkey, /^[234567a-j][234567a-z]{12}$/);
    assert.deepEqual(first.record, {
      $type: 'fm.teal.feed.play',
      trackName: 'Élan',
      artists: [{ artistName: 'Nightwish' }, { artistName: 'Troy' }],
      releaseName: 'Endless Forms',
      duration: 283,
      submissionClientAgent: 'jsmusicdb/6.0.0',
      playedTime: new Date(NOW * 1000).toISOString(),
    });
  });

  it('renews a session that ended, and keeps the new one', async () => {
    const { scrobbler } = start(tealfm);
    const account = accountOf('me', data);
    answer({ error: 'ExpiredToken' }, 400);
    answer({ accessJwt: 'new', refreshJwt: 'next' });
    answer({});
    await scrobbler.nowPlaying(track, account);
    assert.equal(asked[1].headers.Authorization, 'Bearer refresh');
    assert.equal(asked[2].headers.Authorization, 'Bearer new');
    assert.equal(asked[2].body.rkey, 'self');
    assert.deepEqual(account.kept, {
      ...data,
      accessJwt: 'new',
      refreshJwt: 'next',
    });
  });

  it('uses the session another tab renewed', async () => {
    const { scrobbler } = start(tealfm);
    const account = accountOf('me', data);
    account.kept = { ...data, accessJwt: 'theirs' };
    answer({ error: 'ExpiredToken' }, 400);
    answer({});
    await scrobbler.nowPlaying(track, account);
    assert.equal(asked[1].headers.Authorization, 'Bearer theirs');
  });

  it('keeps plays when the account has to be linked again', async () => {
    const { scrobbler } = start(tealfm);
    const sent = () =>
      scrobbler.scrobble([play], accountOf('me', data), { late: false });
    answer({ error: 'ExpiredToken' }, 400);
    answer({ error: 'InvalidRequest' }, 400);
    await assert.rejects(sent, error => {
      assert.match(error.message, /linked again/);
      return !error.refused;
    });
    answer({ error: 'InvalidRequest', message: 'bad record' }, 400);
    await assert.rejects(sent, { refused: true });
  });

  it('keeps names within what a record takes', () => {
    assert.equal(fit('short'), 'short');
    const long = fit('é'.repeat(200));
    assert.equal(long, 'é'.repeat(128));
    assert.equal(
      playView({ ...track, artistMbids: ['one'] }, 'x').artists[0].artistMbId,
      undefined,
    );
  });

  it('gives keys that sort by time', async () => {
    const keys = await Promise.all(
      [NOW, NOW + 1, NOW + 2].map(at => playKey(track, at)),
    );
    assert.deepEqual([...keys].sort(), keys);
    assert.notEqual(await playKey({ ...track, title: 'Other' }, NOW), keys[0]);
  });

  it('reads the last listens', async () => {
    const { scrobbler } = start(tealfm);
    answer({
      records: [
        {
          value: {
            trackName: 'One',
            artists: [{ artistName: 'A' }, { artistName: 'B' }],
            releaseMbId: 'mbid:release',
            playedTime: '1970-01-01T00:00:12Z',
          },
        },
      ],
    });
    assert.deepEqual(await scrobbler.recent(5, accountOf('me', data)), [
      {
        artist: 'A, B',
        title: 'One',
        album: '',
        mbid: 'release',
        listenedAt: 12,
      },
    ]);
  });
});

describe('Pleroma', () => {
  const data = {
    server: 'https://social.example',
    username: 'me',
    clientId: 'id',
    clientSecret: 'hush',
    token: 'old',
    refreshToken: 'refresh',
  };

  it('links with the code the server shows', async () => {
    const { scrobbler } = start(pleroma);
    await assert.rejects(scrobbler.link.check({ server: ' ' }), /address/);
    answer({ client_id: 'id', client_secret: 'hush' });
    const { next } = await scrobbler.link.check({
      server: 'social.example/main',
    });
    assert.equal(asked[0].url, 'https://social.example/api/v1/apps');
    assert.match(
      next.page.url,
      /^https:\/\/social\.example\/oauth\/authorize\?response_type=code&client_id=id&/,
    );
    answer({ error: 'invalid_grant' }, 400);
    await assert.rejects(next.check({ code: 'x' }), /does not take this code/);
    answer({ access_token: 'old', refresh_token: 'refresh' });
    answer({ username: 'me' });
    assert.deepEqual(await next.check({ code: ' code ' }), {
      user: 'me@social.example',
      data,
    });
    assert.equal(asked[2].body.code, 'code');
  });

  it('sends a play, with a new token when the old one ended', async () => {
    const { scrobbler } = start(pleroma);
    const account = accountOf('me', data);
    answer({ error: 'Invalid credentials.' }, 403);
    answer({ access_token: 'new', refresh_token: 'next' });
    answer({});
    await scrobbler.scrobble([play], account, { late: false });
    assert.equal(asked[1].body.grant_type, 'refresh_token');
    assert.equal(asked[2].headers.Authorization, 'Bearer new');
    assert.deepEqual(asked[2].body, {
      artist: 'Nightwish feat. Troy',
      title: 'Élan',
      album: 'Endless Forms',
      length: 283_400,
    });
    assert.deepEqual(account.kept, {
      ...data,
      token: 'new',
      refreshToken: 'next',
    });
  });

  it('keeps plays when the account has to be linked again', async () => {
    const { scrobbler } = start(pleroma);
    const sent = () =>
      scrobbler.scrobble([play], accountOf('me', data), { late: false });
    answer({}, 401);
    answer({}, 400);
    await assert.rejects(sent, error => !error.refused);
    answer({}, 400);
    await assert.rejects(sent, { refused: true });
  });

  it('reads the last listens, whose names are HTML', async () => {
    const { scrobbler } = start(pleroma);
    answer([
      {
        artist: 'Simon &amp; Garfunkel',
        title: 'It&#39;s &lt;One&gt; &nbsp;',
        created_at: '1970-01-01T00:00:12.000Z',
      },
    ]);
    assert.deepEqual(await scrobbler.recent(5, accountOf('me', data)), [
      {
        artist: 'Simon & Garfunkel',
        title: "It's <One> &nbsp;",
        album: '',
        listenedAt: 12,
      },
    ]);
  });
});

describe('Pano Scrobbler', () => {
  const on = { lastfm: true, listenbrainz: true, librefm: true };

  it('leaves everything to the app until it is turned on', async () => {
    const { host } = start(pano, { settings: { here: false, ...on } });
    assert.deepEqual(host.calls.handOver(['lastfm']), []);
    assert.equal(
      host.calls.unavailable.lastfm,
      'Needs Pano Scrobbler on this device',
    );
  });

  it('takes the services whose switch is on, not ones it does not know', async () => {
    const { host } = start(pano, {
      settings: { here: false, ...on, listenbrainz: false },
      accounts: { lastfm: true, listenbrainz: true },
    });
    await host.settings.set('here', true);
    assert.deepEqual(host.calls.handOver(['lastfm', 'listenbrainz', 'other']), [
      'lastfm',
    ]);
    const reason = 'This account is not linked';
    assert.deepEqual(host.calls.unavailable, {
      lastfm: undefined,
      listenbrainz: undefined,
      librefm: reason,
      tealfm: reason,
      pleroma: reason,
    });
  });
});
