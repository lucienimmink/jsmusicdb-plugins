import { dom, text, until } from './dom.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/starter/index.js';
import { fakeHost, formatOneId, trackId } from './fake-host.mjs';

const manifest = JSON.parse(
  await readFile(new URL('../plugins/starter/plugin.json', import.meta.url)),
);

const track = (id, more) => ({
  id,
  title: id,
  artist: 'Someone',
  album: 'Album',
  path: '/x',
  type: 'flac',
  duration: 200,
  ...more,
});

/** Starts the plugin, with `tracks` remembered, the first one newest. */
const start = async ({ settings, tracks, version = '1.4.0', ...rest } = {}) => {
  const host = fakeHost({
    ...dom,
    settings: { greeting: 'Hello', homePanel: true, shown: 3, ...settings },
    plugin: { id: 'starter', version },
    ...rest,
  });
  if (tracks) host.stored.set('remembered', tracks);
  await activate(host);
  return host;
};

const remembered = host => host.stored.get('remembered').map(({ id }) => id);

/** Opens a page as the app does: load its module, then add its element. */
const open = async ({ element, load }, params) => {
  await load();
  const page = document.createElement(element);
  if (params) page.params = params;
  document.body.append(page);
  return page;
};

const PAGE = '/remembered{/:order}?';
const flat = element => element.textContent.replace(/\s+/g, ' ').trim();

afterEach(() => {
  document.body.replaceChildren();
  mock.restoreAll();
});

describe('starter', () => {
  it('defines everything its manifest lists, and nothing else', async () => {
    const { calls } = await start();
    const { settings, pages, ...points } = manifest.contributes;
    assert.ok(settings.length);
    assert.deepEqual(
      Object.keys(calls.pages),
      pages.map(({ path }) => path),
    );
    for (const [point, items] of Object.entries(points)) {
      assert.deepEqual(
        Object.keys(calls[point]),
        items.map(({ id }) => id),
        point,
      );
    }
  });

  it('remembers the playing track once, newest first', async () => {
    const host = await start();
    const { run } = host.calls.nowPlayingActions.remember;
    await run(track('a'));
    await run(track('b'));
    await run(track('a'));
    assert.deepEqual(remembered(host), ['b', 'a']);
    assert.deepEqual(host.calls.notify, [
      'Remembered a',
      'Remembered b',
      'Remembered a',
    ]);
  });

  it('keeps both of two tracks remembered at the same time', async () => {
    const host = await start();
    const { run } = host.calls.nowPlayingActions.remember;
    await Promise.all([run(track('a')), run(track('b'))]);
    assert.deepEqual(remembered(host), ['b', 'a']);
  });

  it('keeps at most 50 tracks', async () => {
    const host = await start();
    const { run } = host.calls.nowPlayingActions.remember;
    for (let i = 0; i < 55; i++) await run(track(`t${i}`));
    assert.equal(remembered(host).length, 50);
    assert.equal(remembered(host)[0], 't54');
  });

  it('does nothing when nothing plays', async () => {
    const host = await start();
    await host.calls.nowPlayingActions.remember.run(undefined);
    assert.equal(host.stored.size, 0);
    assert.deepEqual(host.calls.notify, []);
  });

  it('remembers the tracks of an album, in their order', async () => {
    const asked = [];
    const host = await start({ tracks: [track('b'), track('old')] });
    host.library.tracks = async (...names) => {
      asked.push(names);
      return [track('a'), track('b'), track('c')];
    };
    await host.calls.albumActions.remember.run({ name: 'One', artist: 'Band' });
    assert.deepEqual(asked, [['Band', 'One']]);
    assert.deepEqual(remembered(host), ['a', 'c', 'b', 'old']);
    assert.deepEqual(host.calls.notify, ['Remembered One']);
  });
});

describe('starter: track ids from before collection format 2', () => {
  const KEY = 'SomeoneAlbum11Songflac';
  const now = trackId(KEY);
  const old = formatOneId(KEY);
  const inCollection = async id =>
    id === now ? track(now, { title: 'Song' }) : undefined;

  it('finds a track by its old id, as the app does', async () => {
    const host = fakeHost({ track: inCollection });
    assert.equal((await host.library.track(old))?.id, now);
  });

  it('saves the new id the next time it saves', async () => {
    const host = await start({
      tracks: [track(old, { title: 'Song' }), track('gone')],
      track: inCollection,
    });
    await host.calls.nowPlayingActions.remember.run(track(now));
    assert.deepEqual(remembered(host), [now, 'gone']);
    await host.calls.nowPlayingActions.remember.run(track(trackId('other')));
    assert.deepEqual(remembered(host), [trackId('other'), now, 'gone']);
  });

  it('forgets a track by the old id it listed', async () => {
    const host = await start({
      tracks: [track(old, { title: 'Song' }), track('b')],
      track: inCollection,
    });
    const page = await open(host.calls.settingsPages.manage);
    await until(() =>
      assert.deepEqual(text(page, '.row-title'), ['Song', 'b']),
    );
    page.shadowRoot.querySelector('[aria-label="Forget Song"]').click();
    await until(() => assert.deepEqual(remembered(host), ['b']));
  });
});

describe('starter: the page', () => {
  it('lists the tracks in the order of its address', async () => {
    const host = await start({
      tracks: [track('1', { artist: 'Zed' }), track('2', { artist: 'Abe' })],
    });
    const page = await open(host.calls.pages[PAGE], {});
    await until(() => assert.deepEqual(text(page, 'a.row-title'), ['1', '2']));
    assert.deepEqual(text(page, '[aria-current]'), ['Newest first']);
    assert.deepEqual(text(page, '.header'), ['Hello!']);

    page.params = { order: 'artist' };
    await page.updateComplete;
    assert.deepEqual(text(page, 'a.row-title'), ['2', '1']);
    assert.deepEqual(text(page, '[aria-current]'), ['By artist']);

    page.shadowRoot.querySelector('.btn-primary').click();
    assert.deepEqual(host.calls.played[0].ids, ['2', '1']);
  });

  it('says so when there are none, and follows new ones', async () => {
    const host = await start();
    const page = await open(host.calls.pages[PAGE], {});
    await until(() =>
      assert.deepEqual(text(page, '.status-title'), ['Nothing remembered yet']),
    );
    await host.calls.nowPlayingActions.remember.run(track('a'));
    await until(() => assert.deepEqual(text(page, 'a.row-title'), ['a']));
  });

  it('has an element per version, which uses the newest host', async () => {
    const tracks = [track('a')];
    const first = await start({ tracks });
    await open(first.calls.pages[PAGE], {});
    const again = await start({ tracks });
    const page = await open(again.calls.pages[PAGE], {});
    await until(() => assert.deepEqual(text(page, 'a.row-title'), ['a']));
    page.shadowRoot.querySelector('.btn-primary').click();
    assert.equal(first.calls.played.length, 0);
    assert.equal(again.calls.played.length, 1);

    const updated = await start({ version: '1.5.0-beta.1' });
    const { element, load } = updated.calls.pages[PAGE];
    assert.equal(element, 'starter-page-1-5-0-beta-1');
    await load();
    assert.ok(customElements.get(element));
  });
});

describe('starter: the home panel', () => {
  const titles = container =>
    [...container.querySelectorAll('a.row-title')].map(flat);

  it('shows the last tracks, and follows settings and new tracks', async () => {
    const host = await start({
      settings: { shown: 2 },
      tracks: [track('a'), track('b'), track('c')],
    });
    assert.deepEqual(host.calls.homePanelLinks.plays, {
      path: '/plugins/starter/remembered',
      title: 'All remembered tracks',
    });
    const container = document.createElement('div');
    const controller = new AbortController();
    await host.calls.homePanels.plays(container, controller.signal);
    assert.deepEqual(titles(container), ['a', 'b']);
    await host.settings.set('shown', 1);
    await until(() => assert.deepEqual(titles(container), ['a']));
    const { run } = host.calls.nowPlayingActions.remember;
    await run(track('new'));
    await until(() => assert.deepEqual(titles(container), ['new']));

    controller.abort();
    await run(track('later'));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(titles(container), ['new']);
  });

  it('is empty without tracks', async () => {
    const host = await start();
    const container = document.createElement('div');
    await host.calls.homePanels.plays(container, new AbortController().signal);
    assert.equal(container.childElementCount, 0);
  });

  it('hides with its setting', async () => {
    const host = await start({ settings: { homePanel: false } });
    assert.equal(host.calls.hidden.plays, true);
    await host.settings.set('homePanel', true);
    assert.equal(host.calls.hidden.plays, false);
  });
});

describe('starter: the overlay', () => {
  it('shows the track and the time left, until it closes', async () => {
    const player = { state: 'paused', time: 20, track: track('Song') };
    const host = await start({ player });
    const container = document.createElement('div');
    const controller = new AbortController();
    host.calls.nowPlayingOverlays.details(container, controller.signal);
    assert.match(flat(container), /Title Song .*Time left 3:00/);
    player.time = 135;
    host.emitPlayer('seek', { position: 135 });
    assert.match(flat(container), /Time left 1:05/);
    container.querySelector('button').click();
    assert.deepEqual(host.calls.seek, [0]);

    player.track = track('Next');
    host.emitPlayer('track-change', { track: player.track });
    assert.match(flat(container), /Title Next/);
    controller.abort();
    player.track = track('Unseen');
    host.emitPlayer('track-change', { track: player.track });
    assert.match(flat(container), /Title Next/);
  });

  it('is empty when nothing plays', async () => {
    const host = await start();
    const container = document.createElement('div');
    host.calls.nowPlayingOverlays.details(
      container,
      new AbortController().signal,
    );
    assert.equal(container.childElementCount, 0);
  });
});

describe('starter: similar artists', () => {
  const show = async (options, signal = new AbortController().signal) => {
    const host = await start(options);
    host.calls.artistActions.similar.run({ name: 'Band' });
    const [dialog] = host.calls.dialogs;
    const container = document.createElement('div');
    await dialog.render(container, signal);
    return { host, dialog, container };
  };

  it('lists those in the collection', async () => {
    const { host, dialog, container } = await show({
      lastfm: async () => ({
        similarartists: { artist: [{ name: 'Here' }, { name: 'Gone' }] },
      }),
      match: async queries =>
        queries.map(({ artist }) =>
          artist === 'Here'
            ? { name: 'Here', albums: 1, path: '/here' }
            : undefined,
        ),
    });
    assert.equal(dialog.title, 'Similar to Band');
    assert.equal(host.calls.lastfm[0].params.artist, 'Band');
    assert.equal(container.querySelectorAll('li').length, 1);
    assert.equal(flat(container), 'Here 1 album');
    assert.equal(container.querySelector('a').getAttribute('href'), '/here');
  });

  it('takes a single artist, and says so when none is there', async () => {
    const { host, container } = await show({
      lastfm: async () => ({ similarartists: { artist: { name: 'Gone' } } }),
    });
    assert.deepEqual(host.calls.match, [[{ artist: 'Gone' }]]);
    assert.match(flat(container), /^No similar artists/);
  });

  it('says so when Last.fm fails', async () => {
    mock.method(console, 'warn', () => {});
    const { container } = await show();
    assert.match(flat(container), /could not be reached/);
  });

  it('draws nothing more once closed', async () => {
    const { container } = await show(
      { lastfm: async () => ({}) },
      AbortSignal.abort(),
    );
    assert.ok(container.querySelector('loading-indicator'));
    assert.equal(container.querySelector('p'), null);
  });

  it('has no button without a Last.fm key', async () => {
    const without = await start({ lastfmAvailable: false });
    assert.equal(without.calls.artistActions.similar.available(), false);
    const host = await start();
    assert.equal(host.calls.artistActions.similar.available(), true);
  });
});

describe('starter: the settings page', () => {
  it('counts the tracks, and forgets one or all', async () => {
    const host = await start({ tracks: [track('a'), track('b'), track('c')] });
    assert.equal(host.calls.subtitles.manage, '3 tracks');
    const page = await open(host.calls.settingsPages.manage);
    await until(() =>
      assert.deepEqual(text(page, '.row-title'), ['a', 'b', 'c']),
    );
    page.shadowRoot.querySelector('[aria-label="Forget b"]').click();
    await until(() => assert.deepEqual(text(page, '.row-title'), ['a', 'c']));
    await until(() => assert.equal(host.calls.subtitles.manage, '2 tracks'));

    let sure = false;
    globalThis.confirm = () => sure;
    const all = () => page.shadowRoot.querySelector('.btn-destructive');
    all().click();
    assert.deepEqual(remembered(host), ['a', 'c']);
    sure = true;
    all().click();
    await until(() =>
      assert.deepEqual(text(page, 'p'), ['Nothing remembered yet.']),
    );
    assert.deepEqual(remembered(host), []);
  });
});
