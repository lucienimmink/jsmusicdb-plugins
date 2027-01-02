import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activate } from '../plugins/manual-scrobbling/index.js';
import { createStore } from '../plugins/manual-scrobbling/store.js';
import { fakeHost } from './fake-host.mjs';

const NOW = 1_765_700_000; // seconds
const DAY = 24 * 60 * 60;

const play = (title, scrobbledAt = NOW - 60) => ({
  track: {
    id: title,
    title,
    artist: 'Dream Theater',
    album: 'A Dramatic Turn of Events',
    duration: 523,
  },
  scrobbledAt,
});

const setup = async (options = {}) => {
  const host = fakeHost(options);
  const store = createStore(host, { now: () => NOW * 1000 });
  await store.load();
  return { host, store };
};

describe('manual scrobbling: keeping plays', () => {
  it('keeps a play with the services it was held back from', async () => {
    const { host, store } = await setup();
    await store.add(play('One'), ['listenbrainz', 'lastfm']);
    await store.add(play('Two'), ['lastfm']);

    const [newest, oldest] = store.entries();
    assert.equal(newest.track, 'Two');
    assert.deepEqual(oldest.pending, ['lastfm', 'listenbrainz']);
    assert.deepEqual(store.counts(), {
      lastfm: 2,
      listenbrainz: 1,
      librefm: 0,
      tealfm: 0,
    });
    assert.equal(host.stored.get('entries').length, 2);
  });

  it('keeps nothing for no services', async () => {
    const { store } = await setup();
    await store.add(play('One'), []);
    assert.equal(store.entries().length, 0);
  });

  it('reads what it kept earlier', async () => {
    const { host, store } = await setup();
    await store.add(play('One'), ['lastfm']);
    const again = createStore(host);
    await again.load();
    assert.equal(again.entries()[0].track, 'One');
  });
});

describe('manual scrobbling: sending', () => {
  it('sends Last.fm in batches of 50, oldest first, and takes them off', async () => {
    const { host, store } = await setup();
    for (let i = 0; i < 120; i++) {
      await store.add(play(`T${i}`, NOW - 1000 + i), [
        'lastfm',
        'listenbrainz',
      ]);
    }
    const result = await store.send('lastfm');

    assert.deepEqual(
      host.calls.scrobble.map(batch => batch.length),
      [50, 50, 20],
    );
    assert.equal(host.calls.scrobble[0][0].track, 'T0');
    assert.deepEqual(host.calls.scrobble[0][0], {
      artist: 'Dream Theater',
      track: 'T0',
      album: 'A Dramatic Turn of Events',
      timestamp: NOW - 1000,
      duration: 523,
    });
    assert.equal(result.sent, 120);
    // still waiting for ListenBrainz
    assert.deepEqual(store.counts(), {
      lastfm: 0,
      listenbrainz: 120,
      librefm: 0,
      tealfm: 0,
    });
  });

  it('sends ListenBrainz in batches of 1000, then the entries go', async () => {
    const { host, store } = await setup();
    for (let i = 0; i < 1001; i++) {
      await store.add(play(`T${i}`), ['listenbrainz']);
    }
    await store.send('listenbrainz');
    assert.deepEqual(
      host.calls.submit.map(batch => batch.length),
      [1000, 1],
    );
    assert.equal(host.calls.submit[0][0].durationMs, 523_000);
    assert.equal(host.calls.submit[0][0].listenedAt, NOW - 60);
    assert.equal(store.entries().length, 0);
  });

  it('keeps a batch that fails, and what comes after it', async () => {
    let calls = 0;
    const { store } = await setup({
      scrobble: async scrobbles => {
        if (++calls === 2) throw new Error('Last.fm is down');
        return { accepted: scrobbles.length, ignored: 0 };
      },
    });
    for (let i = 0; i < 120; i++) {
      await store.add(play(`T${i}`), ['lastfm']);
    }
    const result = await store.send('lastfm');
    assert.equal(result.sent, 50);
    assert.equal(result.error.message, 'Last.fm is down');
    assert.equal(store.counts().lastfm, 70);
  });

  it('counts what Last.fm ignored, and does not send it again', async () => {
    const { store } = await setup({
      scrobble: async () => ({ accepted: 1, ignored: 1 }),
    });
    await store.add(play('One'), ['lastfm']);
    await store.add(play('Two'), ['lastfm']);
    const result = await store.send('lastfm');
    assert.deepEqual([result.sent, result.ignored], [1, 1]);
    assert.equal(store.counts().lastfm, 0);
  });

  it('keeps plays over 14 days old back from Last.fm until dropped', async () => {
    const { host, store } = await setup();
    await store.add(play('Old', NOW - 15 * DAY), ['lastfm', 'listenbrainz']);
    await store.add(play('New'), ['lastfm']);
    assert.equal(store.oldFor('lastfm'), 1);

    const result = await store.send('lastfm');
    assert.equal(result.skipped, 1);
    assert.deepEqual(
      host.calls.scrobble.flat().map(s => s.track),
      ['New'],
    );

    await store.dropOldFor('lastfm');
    assert.equal(store.oldFor('lastfm'), 0);
    // ListenBrainz takes old listens: still there for it
    assert.deepEqual(store.entries()[0].pending, ['listenbrainz']);
  });
});

describe('manual scrobbling: removing', () => {
  it('removes one entry, one service, or everything', async () => {
    const { store } = await setup();
    await store.add(play('One'), ['lastfm', 'listenbrainz']);
    await store.add(play('Two'), ['lastfm', 'listenbrainz']);
    await store.add(play('Three'), ['listenbrainz']);

    await store.remove(store.entries()[0].id);
    assert.equal(store.entries().length, 2);

    await store.clear('lastfm');
    assert.deepEqual(store.counts(), {
      lastfm: 0,
      listenbrainz: 2,
      librefm: 0,
      tealfm: 0,
    });

    await store.clear();
    assert.equal(store.entries().length, 0);
  });

  it('does one change at a time', async () => {
    const { store } = await setup();
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        store.add(play(`T${i}`), ['lastfm']),
      ),
    );
    assert.equal(store.entries().length, 20);
  });
});

describe('manual scrobbling: the old list', () => {
  it('takes it over once, for Last.fm only, newest first', async () => {
    const legacy = [
      { artist: 'A', track: 'Older', album: 'X', timestamp: NOW - 500 },
      { artist: 'B', track: 'Newer', timestamp: NOW - 100 },
    ];
    const { host, store } = await setup({ legacy });
    await store.add(play('Played', NOW - 300), ['listenbrainz']);

    assert.equal(await store.importLegacy(), 2);
    assert.deepEqual(
      store.entries().map(entry => [entry.track, entry.pending.join()]),
      [
        ['Newer', 'lastfm'],
        ['Played', 'listenbrainz'],
        ['Older', 'lastfm'],
      ],
    );
    assert.equal(await store.importLegacy(), 0);
    assert.equal(host.stored.get('imported-scrobble-cache'), true);
  });
});

describe('manual scrobbling: in the app', () => {
  it('asks for a page in the Plugins view', async () => {
    const host = fakeHost();
    await activate(host);
    assert.deepEqual(Object.keys(host.calls.pages), ['/saved']);
    assert.equal(host.calls.pages['/saved'].element, 'manual-scrobbling-saved');
  });

  it('holds back for linked accounts whose switch is on', async () => {
    const host = fakeHost({
      accounts: { lastfm: true, listenbrainz: false },
      settings: { lastfm: true, listenbrainz: true },
    });
    await activate(host);
    const [holder] = host.calls.holdBack;
    assert.deepEqual(holder.services(), ['lastfm']);
    assert.deepEqual(host.calls.hidden, {
      lastfm: false,
      listenbrainz: true,
      librefm: true,
      tealfm: true,
    });
  });

  it('holds back for the other services of an app from 5.16 on', async () => {
    const host = fakeHost({
      accounts: { librefm: true, pleroma: true },
      settings: { librefm: true, lastfm: true },
      send: async (_, plays) => ({ accepted: plays.length, ignored: 0 }),
    });
    await activate(host);
    assert.deepEqual(host.calls.holdBack[0].services(), ['librefm']);
  });

  it('sends through the app from 5.16 on, as many as a service takes', async () => {
    const { host, store } = await setup({
      send: async (_, plays) => ({ accepted: plays.length, ignored: 0 }),
      limits: { tealfm: { batch: 2, maxAge: 3600 } },
    });
    const withIds = play('One');
    withIds.track.mbid = 'release';
    await store.add(play('Old', NOW - 7200), ['tealfm']);
    await store.add(withIds, ['tealfm']);
    await store.add(play('Two'), ['tealfm']);
    await store.add(play('Three'), ['tealfm']);

    const result = await store.send('tealfm');
    assert.deepEqual([result.sent, result.skipped], [3, 1]);
    assert.deepEqual(
      host.calls.send.map(({ service, plays }) => [service, plays.length]),
      [
        ['tealfm', 2],
        ['tealfm', 1],
      ],
    );
    assert.deepEqual(host.calls.send[0].plays[0], {
      track: {
        artist: 'Dream Theater',
        artists: ['Dream Theater'],
        albumArtist: '',
        title: 'One',
        album: 'A Dramatic Turn of Events',
        duration: 523,
        mbid: 'release',
      },
      scrobbledAt: NOW - 60,
    });
  });
});
