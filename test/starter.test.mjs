import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { fakeHost } from './fake-host.mjs';

// Node has no custom elements; the page only needs to be registered
before(() => {
  const defined = new Map();
  globalThis.customElements ??= {
    get: name => defined.get(name),
    define: (name, element) => void defined.set(name, element),
  };
});

const start = async (settings, version = '1.2.0') => {
  const { activate } = await import('../plugins/starter/index.js');
  const host = fakeHost({
    settings: { greeting: 'Hello', shown: 3, ...settings },
    plugin: { id: 'starter', version },
  });
  activate(host);
  return host;
};

const track = (id, title = id) => ({
  id,
  title,
  artist: 'Someone',
  path: '/x',
});

describe('starter', () => {
  it('adds its page, home panel and Now playing button', async () => {
    const host = await start();
    assert.deepEqual(host.calls.pages['/remembered'], {
      element: 'starter-page-1-2-0',
    });
    assert.ok(customElements.get('starter-page-1-2-0'));
    assert.equal(typeof host.calls.homePanels.plays, 'function');
    assert.equal(typeof host.calls.nowPlayingActions.remember.run, 'function');
  });

  it('can be activated twice with the same version', async () => {
    await start();
    await start();
  });

  it('defines a new page element for a new version, as after an update', async () => {
    const before = await start({}, '1.2.0');
    const after = await start({}, '1.3.0-beta.1');
    assert.equal(
      before.calls.pages['/remembered'].element,
      'starter-page-1-2-0',
    );
    assert.equal(
      after.calls.pages['/remembered'].element,
      'starter-page-1-3-0-beta-1',
    );
    assert.ok(customElements.get('starter-page-1-3-0-beta-1'));
  });

  it('remembers the playing track once, newest first', async () => {
    const host = await start();
    const { run } = host.calls.nowPlayingActions.remember;
    await run(track('a'));
    await run(track('b'));
    await run(track('a'));
    assert.deepEqual(
      host.stored.get('remembered').map(known => known.id),
      ['b', 'a'],
    );
    assert.deepEqual(host.calls.notify, [
      'Remembered a',
      'Remembered b',
      'Remembered a',
    ]);
  });

  it('keeps at most 50 tracks', async () => {
    const host = await start();
    const { run } = host.calls.nowPlayingActions.remember;
    for (let i = 0; i < 55; i++) await run(track(`t${i}`));
    const remembered = host.stored.get('remembered');
    assert.equal(remembered.length, 50);
    assert.equal(remembered[0].id, 't54');
  });

  it('does nothing when nothing plays', async () => {
    const host = await start();
    await host.calls.nowPlayingActions.remember.run(undefined);
    assert.equal(host.stored.size, 0);
    assert.deepEqual(host.calls.notify, []);
  });
});
