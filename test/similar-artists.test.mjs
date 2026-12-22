import { dom } from './dom.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/similar-artists/index.js';
import { fakeHost } from './fake-host.mjs';

const manifest = JSON.parse(
  await readFile(
    new URL('../plugins/similar-artists/plugin.json', import.meta.url),
  ),
);

const flat = element => element.textContent.replace(/\s+/g, ' ').trim();

const start = async options => {
  const host = fakeHost({
    ...dom,
    plugin: { id: 'similar-artists', version: '1.0.0' },
    ...options,
  });
  await activate(host);
  return host;
};

afterEach(() => mock.restoreAll());

describe('similar-artists', () => {
  it('defines everything its manifest lists, and nothing else', async () => {
    const { calls } = await start();
    for (const [point, items] of Object.entries(manifest.contributes)) {
      assert.deepEqual(
        Object.keys(calls[point]),
        items.map(({ id }) => id),
        point,
      );
    }
  });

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
