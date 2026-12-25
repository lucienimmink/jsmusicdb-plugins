import { dom, text, until } from './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { createCache, MOST } from '../plugins/lyrics/cache.js';
import { Clock, lineAt } from '../plugins/lyrics/clock.js';
import { activate } from '../plugins/lyrics/index.js';
import { parseLrc } from '../plugins/lyrics/lrc.js';
import { findLyrics } from '../plugins/lyrics/lrclib.js';
import { fakeHost } from './fake-host.mjs';

// made-up lines: real lyrics are copyrighted
const SYNCED = `[00:01.00] First made-up line
[00:04.00] Second made-up line
[00:06.00]
[00:16.00] Third made-up line`;
const track = {
  id: 't1',
  title: 'Song',
  artist: 'Band',
  album: 'Album',
  duration: 200.4,
};
const settings = () => ({ karaoke: true, fontSize: 24, offset: 0 });

/** Answers LRCLIB's calls in turn, and keeps what was asked. */
const lrclib = (...answers) => {
  const asked = [];
  mock.method(globalThis, 'fetch', async (url, { signal } = {}) => {
    asked.push(Object.fromEntries(new URL(url).searchParams));
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    await undefined;
    signal?.throwIfAborted();
    return answer
      ? Response.json(answer)
      : new Response('{"name":"TrackNotFound"}', { status: 404 });
  });
  return asked;
};

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
  document.body.replaceChildren();
});

describe('reading LRC', () => {
  it('reads lines, and a long pause as a gap', () => {
    assert.deepEqual(parseLrc(SYNCED), [
      { time: 1, text: 'First made-up line' },
      { time: 4, text: 'Second made-up line' },
      { time: 6, gap: 10 },
      { time: 16, text: 'Third made-up line' },
    ]);
  });

  it('starts with a gap for a long intro', () => {
    const intro = [
      { time: 0, gap: 20 },
      { time: 20, text: 'One' },
    ];
    assert.deepEqual(parseLrc('[00:20.00]One'), intro);
    assert.deepEqual(parseLrc('[00:00.00]\n[00:20.00]One\n[00:30.00]'), intro);
  });

  it('puts repeated and unordered lines in order', () => {
    assert.deepEqual(
      parseLrc('[00:03.5][00:01.25]Chorus\r\n[ar:Band]\n[00:02]Verse'),
      [
        { time: 1.25, text: 'Chorus' },
        { time: 2, text: 'Verse' },
        { time: 3.5, text: 'Chorus' },
      ],
    );
  });

  it('applies an offset and leaves the times of words out', () => {
    assert.deepEqual(
      parseLrc('[offset:+500]\n[00:02.00]<00:02.00>One <00:02.50>two'),
      [{ time: 1.5, text: 'One two' }],
    );
  });

  it('joins a translation at the same time', () => {
    assert.deepEqual(parseLrc('[00:02.00]One\n[00:02.00]Een'), [
      { time: 2, text: 'One\nEen' },
    ]);
  });

  it('has nothing for text without times', () => {
    assert.equal(parseLrc('Just\nwords'), undefined);
    assert.equal(parseLrc('[00:01.00]'), undefined);
  });
});

describe('the clock', () => {
  const lines = parseLrc(SYNCED);
  const start = ({ time = 0, state = 'playing', offset = 0 } = {}) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const player = { state, time, track };
    const host = fakeHost({ player, settings: { ...settings(), offset } });
    const controller = new AbortController();
    const seen = [];
    const clock = new Clock(
      host,
      (index, elapsed) => seen.push([index, elapsed]),
      controller.signal,
    );
    clock.set(lines);
    const pass = seconds => {
      player.time += seconds;
      mock.timers.tick(seconds * 1000);
    };
    return { player, host, controller, seen, pass, clock };
  };

  it('finds the line at a time', () => {
    const at = time => lineAt(lines, time);
    assert.deepEqual([0, 0.96, 1, 3.9, 4, 100].map(at), [-1, 0, 0, 0, 1, 3]);
    assert.equal(lineAt([], 1), -1);
  });

  it('says when the next line starts', () => {
    const { seen, pass } = start();
    assert.deepEqual(seen, [[-1, 0]]);
    pass(1);
    pass(3);
    assert.deepEqual(seen.slice(1), [
      [0, 0],
      [1, 0],
    ]);
  });

  it('waits for a stream that stalls', () => {
    const { seen, player } = start({ time: 0.5 });
    mock.timers.tick(3000);
    assert.deepEqual(seen, [[-1, 0.5]]);
    player.time = 1;
    mock.timers.tick(500);
    assert.deepEqual(seen.at(-1), [0, 0]);
  });

  it('stands still while paused, and goes on', () => {
    const { seen, player, host } = start();
    player.state = 'paused';
    host.emitPlayer('playback-state', { state: 'paused' });
    const before = seen.length;
    player.time = 1;
    mock.timers.tick(10_000);
    assert.equal(seen.length, before);
    player.state = 'playing';
    host.emitPlayer('playback-state', { state: 'playing' });
    assert.deepEqual(seen.at(-1), [0, 0]);
  });

  it('follows a seek, also within a line', () => {
    const { seen, player, host } = start();
    player.time = 8;
    host.emitPlayer('seek', { position: 8 });
    assert.deepEqual(seen.at(-1), [2, 2]);
    player.time = 10;
    host.emitPlayer('seek', { position: 10 });
    assert.deepEqual(seen.at(-1), [2, 4]);
  });

  it('shows lines later with a higher offset', async () => {
    const { seen, host } = start({ time: 4.5, offset: 1000 });
    assert.deepEqual(seen.at(-1), [0, 2.5]);
    await host.settings.set('offset', 0);
    assert.deepEqual(seen.at(-1), [1, 0.5]);
  });

  it('stops with its signal', () => {
    const { seen, pass, controller } = start();
    controller.abort();
    pass(5);
    assert.equal(seen.length, 1);
  });
});

describe('LRCLIB', () => {
  it('asks with the length, and takes both kinds', async () => {
    const asked = lrclib({ syncedLyrics: SYNCED, plainLyrics: '\nLine\n' });
    assert.deepEqual(await findLyrics(track), {
      synced: SYNCED,
      plain: 'Line',
    });
    assert.deepEqual(asked, [
      {
        artist_name: 'Band',
        track_name: 'Song',
        album_name: 'Album',
        duration: '200',
      },
    ]);
  });

  it('asks again without the album', async () => {
    const asked = lrclib(undefined, { instrumental: true });
    assert.deepEqual(await findLyrics(track), { instrumental: true });
    assert.deepEqual(
      asked.map(({ album_name }) => album_name),
      ['Album', undefined],
    );
  });

  it('tells not found from out of reach', async () => {
    lrclib(undefined);
    assert.equal(await findLyrics(track), undefined);
    mock.method(
      globalThis,
      'fetch',
      async () => new Response('', { status: 503 }),
    );
    await assert.rejects(findLyrics(track), /503/);
  });
});

describe('the cache', () => {
  it('finds the same track by another id', async () => {
    const cache = createCache(fakeHost().storage);
    await cache.write(track, { plain: 'Line' });
    assert.deepEqual(await cache.read({ ...track, id: 'local:1' }), {
      lyrics: { plain: 'Line' },
    });
    assert.equal(await cache.read({ ...track, duration: 250 }), undefined);
  });

  it('keeps "not found" for a week', async () => {
    const cache = createCache(fakeHost().storage);
    const day = 24 * 60 * 60 * 1000;
    await cache.write(track, undefined, 0);
    assert.deepEqual(await cache.read(track, 6 * day), { lyrics: undefined });
    assert.equal(await cache.read(track, 8 * day), undefined);
  });

  it('drops the least recently shown', async () => {
    const host = fakeHost();
    const cache = createCache(host.storage);
    const nth = n => ({ ...track, title: `Song ${n}` });
    for (let n = 0; n < MOST; n++) await cache.write(nth(n), { plain: 'x' });
    await cache.read(nth(0));
    await cache.write(nth(MOST), { plain: 'x' });
    assert.ok(await cache.read(nth(0)));
    assert.equal(await cache.read(nth(1)), undefined);
    assert.equal(host.stored.size, MOST + 1);
  });
});

describe('the overlay', () => {
  const open = async ({ time = 0, state = 'paused', ...own } = {}) => {
    const player = { state, time, track };
    const host = fakeHost({
      ...dom,
      plugin: { id: 'lyrics', version: '1.0.0' },
      settings: { ...settings(), ...own },
      player,
    });
    activate(host);
    const container = document.createElement('div');
    document.body.append(container);
    const { signal } = new AbortController();
    await host.calls.nowPlayingOverlays.lyrics(container, signal);
    return { host, player, container, view: container.firstElementChild };
  };
  const message = view => text(view, '.message')[0];

  it('looks nothing up until it opens', async () => {
    const asked = lrclib({ plainLyrics: 'Line' });
    const host = fakeHost({ ...dom, player: { state: 'playing', track } });
    activate(host);
    assert.equal(asked.length, 0);
  });

  it('marks the current line and seeks to a chosen one', async () => {
    lrclib({ syncedLyrics: SYNCED });
    const { host, view } = await open({ time: 4.2, offset: 100 });
    await until(() =>
      assert.deepEqual(text(view, '[aria-current]'), ['Second made-up line']),
    );
    assert.equal(text(view, '.line').length, 4);
    // the whole panel, not one as small as a message, each time it draws
    for (let draws = 0; draws < 3; draws++) {
      assert.equal(view.hasAttribute('data-message'), false);
      view.requestUpdate();
      await view.updateComplete;
    }
    view.shadowRoot.querySelectorAll('.line button')[3].click();
    assert.deepEqual(host.calls.seek, [16.1]);
  });

  it('shows plain text without karaoke', async () => {
    lrclib({ syncedLyrics: SYNCED, plainLyrics: 'Plain made-up line' });
    const { host, view } = await open({ karaoke: false });
    await until(() =>
      assert.deepEqual(text(view, '.plain'), ['Plain made-up line']),
    );
    await host.settings.set('karaoke', true);
    await until(() => assert.equal(text(view, '.line').length, 4));
  });

  it('says when there are none, or it is instrumental', async () => {
    lrclib(undefined, undefined, { instrumental: true });
    const { host, view } = await open();
    await until(() => assert.equal(message(view), 'No lyrics for this track'));
    host.emitPlayer('track-change', { track: { ...track, title: 'Other' } });
    await until(() => assert.equal(message(view), 'Instrumental'));
    assert.equal(view.dataset.message, '');
  });

  it('keeps the panel between the lyrics of two tracks', async () => {
    let answer;
    let asked = 0;
    mock.method(globalThis, 'fetch', () =>
      asked++
        ? new Promise(resolve => (answer = resolve))
        : Promise.resolve(Response.json({ plainLyrics: 'Line' })),
    );
    const { host, view } = await open();
    assert.equal(view.dataset.message, 'loading');
    await until(() => assert.deepEqual(text(view, '.plain'), ['Line']));
    host.emitPlayer('track-change', { track: { ...track, title: 'Other' } });
    await until(() => assert.match(message(view), /Looking for lyrics/));
    await until(() => assert.ok(answer));
    assert.equal(view.hasAttribute('data-message'), false);
    answer(Response.json({ instrumental: true }));
    await until(() => assert.equal(message(view), 'Instrumental'));
    assert.equal(view.dataset.message, '');
  });

  it('can try again, and keeps no failure', async () => {
    mock.method(console, 'warn', () => {});
    lrclib(new TypeError('offline'), { plainLyrics: 'Line' });
    const { host, view } = await open();
    await until(() => assert.match(message(view), /could not be loaded/));
    assert.equal(host.stored.size, 0);
    view.shadowRoot.querySelector('button').click();
    await until(() => assert.deepEqual(text(view, '.plain'), ['Line']));
  });

  it('shows the lyrics of the last track chosen', async () => {
    let answer;
    const signals = [];
    mock.method(globalThis, 'fetch', (url, { signal }) => {
      signals.push(signal);
      if (signals.length > 1) {
        return Promise.resolve(Response.json({ plainLyrics: 'New' }));
      }
      return new Promise(resolve => (answer = resolve));
    });
    const { host, view } = await open();
    await until(() => assert.equal(signals.length, 1));
    host.emitPlayer('track-change', { track: { ...track, title: 'Other' } });
    assert.equal(signals[0].aborted, true);
    answer(Response.json({ plainLyrics: 'Old' }));
    await until(() => assert.deepEqual(text(view, '.plain'), ['New']));
  });

  it('stops listening when it closes', async () => {
    const asked = lrclib({ plainLyrics: 'Line' });
    const { host, view, container } = await open();
    await until(() => assert.equal(text(view, '.plain').length, 1));
    container.remove();
    host.emitPlayer('track-change', { track: { ...track, title: 'Other' } });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(asked.length, 1);
  });
});
