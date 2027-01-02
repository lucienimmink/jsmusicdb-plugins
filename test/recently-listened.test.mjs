import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { dom, text, until } from './dom.mjs';
import { activate } from '../plugins/recently-listened/index.js';
import {
  createRows,
  isListenOf,
  merge,
  stillPending,
} from '../plugins/recently-listened/listens.js';
import { createFeed } from '../plugins/recently-listened/feed.js';
import { fakeHost } from './fake-host.mjs';

const now = () => Math.floor(Date.now() / 1000);
const listen = (title, ago = 600, artist = 'Faun') => ({
  artist,
  title,
  album: 'HEX',
  loved: false,
  listenedAt: now() - ago,
});
const TELLS = { batch: 1, recent: true };
const send = async () => ({ accepted: 0, ignored: 0 });

const setup = (options = {}) =>
  fakeHost({
    ...dom,
    send,
    settings: { count: 4 },
    accounts: { lastfm: true },
    limits: { lastfm: TELLS, listenbrainz: TELLS },
    recent: async service => [listen(`From ${service}`)],
    ...options,
  });

let controller;
beforeEach(() => (controller = new AbortController()));
afterEach(() => {
  controller.abort();
  document.body.replaceChildren();
});

const show = async host => {
  activate(host);
  const container = document.createElement('div');
  document.body.append(container);
  await host.calls.homePanels.recent(container, controller.signal);
  return container;
};
const names = container =>
  text(container.firstElementChild, '.row:not([hidden]) .name');
const shows = (container, expected) =>
  until(() => assert.deepEqual(names(container), expected));
const buttons = container => [
  ...container.firstElementChild.shadowRoot.querySelectorAll('button'),
];

describe('recently listened: the panel', () => {
  it('shows the listens of the one linked service, without buttons', async () => {
    const host = setup();
    const container = await show(host);
    await shows(container, ['Faun • From lastfm']);
    assert.equal(host.calls.hidden.recent, false);
    assert.equal(buttons(container).length, 0);
    assert.deepEqual(host.calls.recent, [{ service: 'lastfm', limit: 10 }]);
  });

  it('is hidden without a linked account', async () => {
    const host = setup({ accounts: {} });
    const container = await show(host);
    assert.equal(host.calls.hidden.recent, true);
    assert.equal(container.childNodes.length, 0);
  });

  it('switches between linked services, and remembers which', async () => {
    const host = setup({
      accounts: { listenbrainz: true, lastfm: true, other: true },
      limits: {
        lastfm: TELLS,
        listenbrainz: TELLS,
        other: { batch: 1, recent: false },
      },
    });
    const container = await show(host);
    await shows(container, ['Faun • From lastfm']);
    const [lastfm, listenbrainz, ...rest] = buttons(container);
    assert.equal(rest.length, 0);
    assert.equal(lastfm.getAttribute('aria-pressed'), 'true');
    assert.equal(listenbrainz.textContent.trim(), 'The listenbrainz');

    listenbrainz.click();
    await shows(container, ['Faun • From listenbrainz']);
    assert.equal(buttons(container)[1].getAttribute('aria-pressed'), 'true');
    assert.equal(host.stored.get('service'), 'listenbrainz');
  });

  it('has as many as the setting says', async () => {
    const host = setup({
      recent: async () =>
        Array.from({ length: 10 }, (_, i) => listen(`T${i}`, 600 * (i + 1))),
    });
    const container = await show(host);
    await until(() => assert.equal(names(container).length, 4));
    await host.settings.set('count', 2);
    await until(() => assert.equal(names(container).length, 2));
  });

  it('has what plays on top, which becomes a listen', async () => {
    const track = { ...listen('New'), id: 'new', duration: 200 };
    const player = { state: 'playing', time: 0, track };
    const host = setup({ player });
    const container = await show(host);
    await shows(container, ['Faun • New', 'Faun • From lastfm']);

    host.emitPlayer('scrobble', { track, loved: true, listenedAt: now() });
    await shows(container, ['Faun • New', 'Faun • From lastfm']);
    player.state = 'stopped';
    host.emitPlayer('playback-state', { state: 'stopped' });
    await until(() =>
      assert.equal(
        container.firstElementChild.shadowRoot.querySelectorAll('.heart')
          .length,
        1,
      ),
    );
    assert.deepEqual(names(container), ['Faun • New', 'Faun • From lastfm']);
  });

  it('says so when a service does not answer', async t => {
    t.mock.method(console, 'error', () => {});
    const container = await show(
      setup({
        recent: async () => {
          throw new Error('down');
        },
      }),
    );
    await until(() =>
      assert.match(
        container.firstElementChild.shadowRoot.textContent,
        /does not answer/,
      ),
    );
  });
});

describe('recently listened: what it reads', () => {
  const watch = async (host, options) => {
    const feed = createFeed(host, options);
    await feed.watch(() => {}, controller.signal);
    return feed;
  };

  it('shows what it kept until the chosen service has started', async () => {
    const limits = { lastfm: TELLS };
    const host = setup({
      accounts: { lastfm: true, listenbrainz: true },
      limits,
    });
    host.stored.set('service', 'listenbrainz');
    host.stored.set('listens', {
      listenbrainz: { user: 'listenbrainz-user', listens: [listen('Kept')] },
    });
    const feed = await watch(host);
    assert.equal(feed.service, 'listenbrainz');
    assert.equal(feed.listens[0].title, 'Kept');
    assert.equal(host.calls.recent.length, 0);

    limits.listenbrainz = TELLS;
    host.emitServices();
    host.emitServices();
    await until(() => assert.equal(feed.listens[0].title, 'From listenbrainz'));
    assert.equal(host.calls.recent.length, 1);
  });

  it('takes another service when the chosen one does not start', async () => {
    const host = setup({
      accounts: { lastfm: true, listenbrainz: true },
      limits: { listenbrainz: TELLS },
    });
    const feed = await watch(host, { wait: 5 });
    assert.equal(feed.service, 'lastfm');
    await until(() => assert.equal(feed.service, 'listenbrainz'));
  });

  it('forgets the listens of an account that is no longer linked', async () => {
    const accounts = { lastfm: true, listenbrainz: true };
    const host = setup({ accounts });
    const feed = await watch(host);
    await until(() => assert.ok(host.stored.get('listens')?.lastfm));
    delete accounts.lastfm;
    host.emit('account-change', { account: 'lastfm' });
    await until(() => assert.equal(feed.service, 'listenbrainz'));
    await until(() =>
      assert.deepEqual(Object.keys(host.stored.get('listens')), [
        'listenbrainz',
      ]),
    );
  });

  it('asks again after a listen, and not once nothing watches', async () => {
    const host = setup();
    await watch(host, { afterListen: 5 });
    await until(() => assert.equal(host.calls.recent.length, 1));
    const scrobble = {
      track: listen('New'),
      loved: false,
      listenedAt: now(),
    };
    host.emitPlayer('scrobble', scrobble);
    await until(() => assert.equal(host.calls.recent.length, 2));
    controller.abort();
    host.emitPlayer('scrobble', scrobble);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(host.calls.recent.length, 2);
  });
});

describe('recently listened: the rows', () => {
  it('leaves out listens the service has, and old ones', () => {
    const pending = [
      listen('Known', 30),
      listen('New', 10),
      listen('Old', 3600),
    ];
    const listens = [listen('known ', 60)];
    const left = stillPending(listens, pending);
    assert.deepEqual(
      left.map(({ title }) => title),
      ['New'],
    );
    assert.deepEqual(
      merge(listens, left).map(({ title }) => title),
      ['New', 'known '],
    );
  });

  it('knows a listen of what plays from one of an earlier time', () => {
    const track = { artist: 'Faun', title: 'Nimue', duration: 200 };
    assert.equal(isListenOf(track, listen('Nimue', 100)), true);
    assert.equal(isListenOf(track, listen('Nimue', 1000)), false);
  });

  it('keeps the row of what played, and lets one go for a moment', () => {
    const rows = createRows();
    const track = { id: 'a', artist: 'Faun', title: 'A', duration: 200 };
    const [b, c] = [listen('B', 600), listen('C', 900)];
    const first = rows.update(track, [b, c], 0);
    const next = { id: 'd', artist: 'Faun', title: 'D', duration: 200 };
    const second = rows.update(next, [listen('A', 5), b], 10);
    assert.deepEqual(
      second.map(({ id, leaving }) => [id, leaving]),
      [
        [3, false],
        [first[0].id, false],
        [first[1].id, false],
        [first[2].id, true],
      ],
    );
    assert.equal(rows.update(next, [listen('A', 5), b], 2000).length, 3);
  });
});
