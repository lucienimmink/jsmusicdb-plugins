import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findInCollection, serviceArt } from '../plugins/history/art.js';
import {
  clockFromTimes,
  clockFromUTC,
  lastfmBuckets,
} from '../plugins/history/buckets.js';
import { createCache, isFresh, TTL } from '../plugins/history/cache.js';
import { createData } from '../plugins/history/data.js';
import { activate } from '../plugins/history/index.js';
import { CLOCK_PAGES, createLastfm } from '../plugins/history/lastfm.js';
import {
  countListens,
  countPreviousListens,
  createListenbrainz,
} from '../plugins/history/listenbrainz.js';
import {
  change,
  isPeriod,
  kindOf,
  periodOf,
  PERIODS,
  SOURCE_NAME,
} from '../plugins/history/model.js';
import { linkedSources, pickSource } from '../plugins/history/sources.js';
import { readManifest } from '../scripts/plugins.mjs';
import { fakeHost } from './fake-host.mjs';

const plugin = { id: 'history', version: '1.0.0' };
const NOW = Date.UTC(2026, 11, 13, 12);
const TO = NOW / 1000;
const WEEK = 7 * 24 * 60 * 60;

describe('listening history: periods and sources', () => {
  it('knows the four periods', () => {
    assert.ok(['week', 'month', 'year', 'all'].every(isPeriod));
    assert.equal(isPeriod('day'), false);
    assert.equal(isPeriod(undefined), false);
  });

  it('understands every choice in plugin.json', async () => {
    const { contributes } = await readManifest('history');
    const options = key =>
      contributes.settings.find(setting => setting.key === key).options;
    assert.deepEqual(
      options('period').map(periodOf),
      PERIODS.map(({ id }) => id),
    );
    assert.deepEqual(options('source').map(kindOf), Object.keys(SOURCE_NAME));
  });

  it('lists the linked accounts, Last.fm first', async () => {
    assert.deepEqual(await linkedSources(fakeHost()), [
      { kind: 'lastfm', user: 'lastfm-user' },
      { kind: 'listenbrainz', user: 'listenbrainz-user' },
    ]);
    const accounts = { lastfm: false, listenbrainz: true };
    assert.deepEqual(await linkedSources(fakeHost({ accounts })), [
      { kind: 'listenbrainz', user: 'listenbrainz-user' },
    ]);
  });

  it('leaves Last.fm out of an app without its key', async () => {
    const sources = await linkedSources(fakeHost({ lastfmAvailable: false }));
    assert.deepEqual(
      sources.map(({ kind }) => kind),
      ['listenbrainz'],
    );
  });

  it('picks the chosen source when it is linked', () => {
    const lastfm = { kind: 'lastfm', user: 'me' };
    const listenbrainz = { kind: 'listenbrainz', user: 'lb' };
    assert.equal(
      pickSource([lastfm, listenbrainz], 'listenbrainz'),
      listenbrainz,
    );
    assert.equal(pickSource([lastfm], 'listenbrainz'), lastfm);
    assert.equal(pickSource([], 'lastfm'), undefined);
  });

  it('gives the change in percent from the period before', () => {
    assert.equal(change(112, 100), 12);
    assert.equal(change(50, 100), -50);
    assert.equal(change(10, 0), undefined);
    assert.equal(change(undefined, 10), undefined);
  });
});

describe('listening history: Last.fm', () => {
  const answers = {
    'user.gettopartists': () => ({
      topartists: {
        artist: [{ name: 'Sirenia', playcount: '12', mbid: 'a1' }],
        '@attr': { total: '34' },
      },
    }),
    'user.gettopalbums': () => ({
      topalbums: {
        album: [
          { name: 'Riddles', playcount: '7', artist: { name: 'Sirenia' } },
        ],
      },
    }),
    'user.gettoptracks': () => ({
      toptracks: {
        track: [
          { name: 'Addiction', playcount: '1', artist: { name: 'Sirenia' } },
        ],
        '@attr': { total: '80' },
      },
    }),
    // 120 in the period, 100 in the one before
    'user.getrecenttracks': ({ to }) => ({
      recenttracks: {
        track: [],
        '@attr': { total: to === String(TO - WEEK) ? '100' : '120' },
      },
    }),
    'user.getinfo': () => ({
      user: { registered: { unixtime: String(Date.UTC(2024, 5, 1) / 1000) } },
    }),
  };
  const setup = (more = {}) => {
    const host = fakeHost({
      lastfm: async (method, params) =>
        ({ ...answers, ...more })[method](params),
    });
    return { host, lastfm: createLastfm(host) };
  };

  it('turns the answers into one history, with the week before', async () => {
    const { host, lastfm } = setup();
    assert.deepEqual(await lastfm.overview('me', 'week', NOW), {
      from: TO - WEEK,
      to: TO,
      scrobbles: 120,
      previousScrobbles: 100,
      artistCount: 34,
      trackCount: 80,
      artists: [{ name: 'Sirenia', plays: 12, mbid: 'a1' }],
      albums: [{ name: 'Riddles', artist: 'Sirenia', plays: 7 }],
      tracks: [{ name: 'Addiction', artist: 'Sirenia', plays: 1 }],
    });
    // the app would give the same answer until it reloads
    assert.ok(host.calls.lastfm.every(({ options }) => options.fresh));
  });

  it('has nothing to compare with for all time', async () => {
    const history = await setup().lastfm.overview('me', 'all', NOW);
    assert.equal(history.from, undefined);
    assert.equal('previousScrobbles' in history, false);
  });

  it('fails when Last.fm does', async () => {
    const { lastfm } = setup({
      'user.gettopalbums': () => {
        throw new Error('User not found');
      },
    });
    await assert.rejects(lastfm.overview('me', 'week', NOW), /User not found/);
  });

  it('counts a bar per day, and keeps the days that are over', async () => {
    const { host, lastfm } = setup();
    const timeline = await lastfm.timeline('me', 'week', NOW);
    assert.equal(timeline.unit, 'day');
    assert.deepEqual(
      timeline.buckets.map(({ count }) => count),
      Array(7).fill(120),
    );
    host.calls.lastfm.length = 0;
    assert.deepEqual(await lastfm.timeline('me', 'week', NOW), timeline);
    // only today is asked again
    assert.equal(host.calls.lastfm.length, 1);
  });

  it('counts a bar per year since the account was made', async () => {
    const timeline = await setup().lastfm.timeline('me', 'all', NOW);
    assert.equal(timeline.unit, 'year');
    assert.equal(timeline.buckets.length, 3);
  });

  it('has no clock for a year', async () => {
    const { host, lastfm } = setup();
    assert.deepEqual(await lastfm.clock('me', 'year', NOW), {
      counts: [],
      unsupported: true,
    });
    assert.equal(host.calls.lastfm.length, 0);
  });

  it('counts the clock from the scrobbles, at most ten pages', async () => {
    const monday9 = new Date(2026, 11, 7, 9, 30).getTime() / 1000;
    const pages = total => ({
      'user.getrecenttracks': () => ({
        recenttracks: {
          track: [
            { name: 'Playing', '@attr': { nowplaying: 'true' } },
            { name: 'A', date: { uts: String(monday9) } },
            { name: 'B', date: { uts: String(monday9 + 60) } },
          ],
          '@attr': { totalPages: String(total) },
        },
      }),
    });
    const one = await setup(pages(1)).lastfm.clock('me', 'week', NOW);
    assert.equal(one.counts[0][9], 2);
    assert.equal(
      one.counts.flat().reduce((a, b) => a + b),
      2,
    );
    assert.equal(one.partial, false);

    const { host, lastfm } = setup(pages(50));
    assert.equal((await lastfm.clock('me', 'month', NOW)).partial, true);
    assert.deepEqual(
      host.calls.lastfm.map(({ params }) => params.page ?? '1'),
      Array.from({ length: CLOCK_PAGES }, (_, i) => String(i + 1)),
    );
  });
});

describe('listening history: ListenBrainz', () => {
  const activity = [
    { from_ts: 0, to_ts: 99, listen_count: 50 },
    { from_ts: 100, to_ts: 149, listen_count: 4 },
    { from_ts: 150, to_ts: 199, listen_count: 5 },
  ];
  const stats = {
    artists: {
      from_ts: 100,
      to_ts: 200,
      total_artist_count: 3,
      artists: [{ artist_name: 'Sirenia', listen_count: 9 }],
    },
    releases: {
      releases: [
        {
          artist_name: 'Sirenia',
          release_name: 'Riddles',
          release_mbid: 'r1',
          listen_count: 5,
        },
      ],
    },
    recordings: {
      total_recording_count: 8,
      recordings: [
        {
          artist_name: 'Sirenia',
          track_name: 'Addiction',
          release_name: 'Riddles',
          listen_count: 2,
        },
      ],
    },
    'listening-activity': { listening_activity: activity },
  };
  const setup = (answers = stats) => {
    const host = fakeHost({
      listenbrainz: async path => {
        const payload = answers[path.split('/').pop()];
        return payload && { payload };
      },
    });
    return { host, listenbrainz: createListenbrainz(host) };
  };

  it('turns the statistics into one history', async () => {
    const { host, listenbrainz } = setup();
    assert.deepEqual(await listenbrainz.overview('a/b', 'all'), {
      from: 100,
      to: 200,
      scrobbles: 9,
      artistCount: 3,
      trackCount: 8,
      artists: [{ name: 'Sirenia', plays: 9 }],
      albums: [{ name: 'Riddles', artist: 'Sirenia', plays: 5, mbid: 'r1' }],
      tracks: [
        { name: 'Addiction', artist: 'Sirenia', album: 'Riddles', plays: 2 },
      ],
    });
    assert.deepEqual(host.calls.listenbrainz[0], {
      path: '/stats/user/a%2Fb/artists',
      params: { range: 'all_time', count: '50' },
    });
    const month = await listenbrainz.overview('a/b', 'month');
    assert.equal(month.previousScrobbles, 50);
  });

  it('asks once for what two views share, and again when told to', async () => {
    const { host, listenbrainz } = setup();
    const asked = () =>
      host.calls.listenbrainz.filter(({ path }) =>
        path.endsWith('/listening-activity'),
      ).length;
    await listenbrainz.overview('me', 'week');
    assert.deepEqual(await listenbrainz.timeline('me', 'week'), {
      unit: 'day',
      utc: true,
      buckets: [
        { from: 100, to: 149, count: 4 },
        { from: 150, to: 199, count: 5 },
      ],
    });
    assert.equal(asked(), 1);
    listenbrainz.clear();
    await listenbrainz.timeline('me', 'week');
    assert.equal(asked(), 2);
  });

  it('says so when no statistics were worked out yet', async () => {
    const { listenbrainz } = setup({});
    assert.equal((await listenbrainz.overview('me', 'week')).empty, true);
    assert.equal((await listenbrainz.clock('me', 'week')).empty, true);
  });

  it('moves the daily activity into local time', async () => {
    const { listenbrainz } = setup({
      'daily-activity': {
        daily_activity: {
          Monday: [{ hour: 23, listen_count: 3 }],
          Sunday: [{ hour: 23, listen_count: 1 }],
        },
      },
    });
    // UTC+1: Monday 23:00 UTC is Tuesday 0:00, Sunday's goes to Monday
    const clock = await listenbrainz.clock('me', 'week', -60);
    assert.equal(clock.counts[1][0], 3);
    assert.equal(clock.counts[0][0], 1);
  });

  it('counts the listens in a period, and in the one before', () => {
    const listens = [
      { from_ts: 0, to_ts: 9, listen_count: 1 },
      { from_ts: 10, to_ts: 19, listen_count: 2 },
      { from_ts: 20, to_ts: 29, listen_count: 4 },
    ];
    assert.equal(countListens(listens, 10, 20), 2);
    assert.equal(countListens(listens), 7);
    assert.equal(countPreviousListens(listens, 20, 30), 2);
    assert.equal(countPreviousListens(listens, 0, 10), undefined);
  });
});

describe('listening history: buckets', () => {
  it('has a day per bar for a month, the last one up to now', () => {
    const now = new Date(2026, 11, 13, 15);
    const buckets = lastfmBuckets('month', now);
    assert.equal(buckets.length, 30);
    assert.deepEqual(buckets[29], {
      from: new Date(2026, 11, 13).getTime() / 1000,
      to: now.getTime() / 1000,
    });
    // across a month's end, each bar starts where the last one ended
    for (let i = 1; i < 30; i++) {
      assert.equal(buckets[i].from, buckets[i - 1].to);
    }
  });

  it('has a month per bar for a year, and a year per bar for all', () => {
    const now = new Date(2026, 11, 13);
    const year = lastfmBuckets('year', now);
    assert.equal(year.length, 12);
    assert.equal(year[0].from, new Date(2026, 0, 1).getTime() / 1000);
    const registered = new Date(2019, 5, 1).getTime() / 1000;
    assert.equal(lastfmBuckets('all', now, registered).length, 8);
    assert.equal(lastfmBuckets('all', now).length, 1);
  });

  it('counts times per weekday and hour, around the week', () => {
    // 13 December 2026 is a Sunday
    const sunday22 = new Date(2026, 11, 13, 22).getTime() / 1000;
    assert.equal(clockFromTimes([sunday22])[6][22], 1);
    // UTC-1: Monday 0:00 UTC is Sunday 23:00
    const utc = { Monday: [{ hour: 0, listen_count: 2 }] };
    assert.equal(clockFromUTC(utc, 60)[6][23], 2);
  });
});

describe('listening history: the cache', () => {
  const source = { kind: 'lastfm', user: 'me' };
  const empty = { artists: [], albums: [], tracks: [] };

  it('keeps each view per source and period, for an hour', async () => {
    const cache = createCache(fakeHost().storage);
    await cache.write('overview', source, 'week', empty, 1000);
    const cached = await cache.read('overview', source, 'week');
    assert.deepEqual(cached, { fetchedAt: 1000, value: empty });
    assert.equal(await cache.read('overview', source, 'month'), undefined);
    assert.equal(await cache.read('clock', source, 'week'), undefined);
    assert.equal(isFresh(cached, 1000 + TTL - 1), true);
    assert.equal(isFresh(cached, 1000 + TTL), false);
  });

  it('gives an old week when a new one cannot be fetched', async () => {
    const host = fakeHost({
      settings: { source: 'Last.fm' },
      lastfm: async () => {
        throw new Error('offline');
      },
    });
    const data = createData(host);
    await assert.rejects(data.week(), /offline/);
    const user = { kind: 'lastfm', user: 'lastfm-user' };
    await data.cache.write('overview', user, 'week', empty, 0);
    assert.deepEqual(await data.week(), empty);
  });
});

describe('listening history: the collection', () => {
  const history = {
    artists: [
      { name: 'ASHES diVIDE', plays: 3 },
      { name: 'Unknown', mbid: 'service-id', plays: 1 },
    ],
    albums: [{ name: 'keep telling', artist: 'ASHES diVIDE', plays: 2 }],
    tracks: [
      { name: 'Too Late', artist: 'ASHES diVIDE', plays: 1 },
      { name: 'Nowhere', artist: 'ASHES diVIDE', plays: 1 },
    ],
  };
  const path = '/letter/A/artist/ASHES';
  const host = fakeHost({
    match: async () => [
      { name: 'Ashes Divide', albums: 1, mbid: 'artist-id', path },
      undefined,
      {
        name: 'Keep Telling',
        artist: 'Ashes Divide',
        mbid: 'release-id',
        path: `${path}/album/KEEP`,
      },
      {
        title: 'Too Late',
        album: 'Keep Telling',
        albumArtist: 'Ashes Divide',
        mbid: 'release-id',
        path: `${path}/album/KEEP?id=1`,
      },
      // how JSMusicDB 4.11.0 answered for a track it does not have
      { title: '', album: '', albumArtist: '', path: '' },
    ],
  });

  it('looks everything up at once, for its page and own art', async () => {
    const found = await findInCollection(host, history);
    assert.deepEqual(host.calls.match, [
      [
        { artist: 'ASHES diVIDE' },
        { artist: 'Unknown' },
        { artist: 'ASHES diVIDE', album: 'keep telling' },
        { artist: 'ASHES diVIDE', track: 'Too Late' },
        { artist: 'ASHES diVIDE', track: 'Nowhere' },
      ],
    ]);
    const { artists, albums, tracks } = history;
    const art = {
      artist: 'Ashes Divide',
      album: 'Keep Telling',
      mbid: 'release-id',
    };
    assert.deepEqual(found.get(artists[0]), {
      path,
      art: { artist: 'Ashes Divide', mbid: 'artist-id' },
    });
    assert.deepEqual(found.get(albums[0]), { path: `${path}/album/KEEP`, art });
    assert.deepEqual(found.get(tracks[0]), {
      path: `${path}/album/KEEP?id=1`,
      art,
    });
    assert.equal(found.has(artists[1]), false);
    assert.equal(found.has(tracks[1]), false);
  });

  it("uses the service's names for the rest", () => {
    assert.deepEqual(serviceArt('artists', history.artists[1]), {
      artist: 'Unknown',
      mbid: 'service-id',
    });
    const track = { name: 'T', artist: 'A', album: 'B', mbid: 'r' };
    assert.deepEqual(serviceArt('tracks', track), {
      artist: 'A',
      album: 'B',
      mbid: 'r',
    });
  });
});

describe('listening history: activate', () => {
  it('adds the page and the panel, with a link to the page', () => {
    const host = fakeHost({ plugin, settings: { homePanel: true } });
    activate(host);
    assert.equal(host.calls.pages['/{:period}?'].element, 'history-page');
    assert.deepEqual(host.calls.homePanelLinks['this-week'], {
      path: '/plugins/history',
      title: 'Listening history',
    });
    assert.equal(host.calls.unavailable.source, undefined);
    assert.equal(host.calls.hidden['this-week'], false);
  });

  it('offers the source only with both accounts linked', () => {
    const accounts = { lastfm: true, listenbrainz: false };
    const host = fakeHost({ plugin, accounts, settings: { homePanel: true } });
    activate(host);
    assert.match(host.calls.unavailable.source, /^Needs both/);
    accounts.listenbrainz = true;
    host.emit('account-change', { account: 'listenbrainz' });
    assert.equal(host.calls.unavailable.source, undefined);
  });

  it('hides the panel without an account, or from its switch', async () => {
    const none = { lastfm: false, listenbrainz: false };
    const host = fakeHost({
      plugin,
      accounts: none,
      settings: { homePanel: true },
    });
    activate(host);
    assert.equal(host.calls.hidden['this-week'], true);
    none.lastfm = true;
    host.emit('account-change', { account: 'lastfm' });
    assert.equal(host.calls.hidden['this-week'], false);
    await host.settings.set('homePanel', false);
    assert.equal(host.calls.hidden['this-week'], true);
  });
});

describe('listening history: names Last.fm changed', () => {
  const OWN = ['Cenobia', 'Kalandra', 'Epica'];
  const setup = () =>
    fakeHost({
      artists: async () => OWN.map(name => ({ name })),
      match: async queries =>
        queries.map(({ artist, album }) =>
          OWN.includes(artist) && album !== 'Else'
            ? { name: album ?? artist, artist, path: `/${artist}` }
            : undefined,
        ),
      lastfm: async (method, { artist }) => {
        assert.equal(method, 'artist.getcorrection');
        const name = { Cenobia: 'Cenobita', Kalandra: 'Petr Kalandra' }[artist];
        return {
          corrections: { correction: { artist: { name: name ?? artist } } },
        };
      },
    });
  const [cenobita, epics, petr, other] = [
    { name: 'Cenobita', plays: 3, mbid: 'wrong' },
    { name: 'Epics', plays: 2 },
    { name: 'The Line', artist: 'Petr Kalandra', plays: 2, mbid: 'x' },
    { name: 'Else', artist: 'Petr Kalandra', plays: 1, mbid: 'y' },
  ];
  const history = {
    artists: [cenobita, epics],
    albums: [petr, other],
    tracks: [],
  };

  it('gives the names of the collection back', async () => {
    const found = await findInCollection(setup(), history, true);
    assert.equal(found.get(cenobita).name, 'Cenobia');
    assert.equal(found.get(cenobita).path, '/Cenobia');
    assert.equal(found.get(petr).artist, 'Kalandra');
    assert.equal(found.get(petr).path, '/Kalandra');
    // an album that is not there still has the right artist
    assert.equal(found.get(other).artist, 'Kalandra');
    assert.equal(found.get(other).path, undefined);
    assert.equal(found.get(other).art.artist, 'Kalandra');
    assert.equal(found.get(other).art.mbid, undefined);
    // alike, but Last.fm does not make the one of the other
    assert.equal(found.has(epics), false);
  });

  it('leaves them when it is turned off', async () => {
    assert.equal((await findInCollection(setup(), history)).size, 0);
  });
});
