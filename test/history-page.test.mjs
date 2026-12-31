import { dom, text, until } from './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { createData } from '../plugins/history/data.js';
import { define } from '../plugins/history/page.js';
import { renderWeek } from '../plugins/history/panel.js';
import { fakeHost } from './fake-host.mjs';

const plugin = { id: 'history', version: '1.0.0' };
const ARTIST = '/letter/S/artist/SIRENIA';
const DAY = 86400;

const overview = () => ({
  from: 0,
  to: 7 * DAY,
  scrobbles: 112,
  previousScrobbles: 100,
  artistCount: 2,
  trackCount: 3,
  artists: [
    { name: 'Sirenia', plays: 10 },
    { name: 'Unknown', plays: 5 },
  ],
  albums: [],
  tracks: [],
});
const timeline = () => ({
  unit: 'day',
  buckets: [
    { from: 0, to: DAY, count: 4 },
    { from: DAY, to: 2 * DAY, count: 0 },
  ],
});
const clock = () => ({
  counts: Array.from({ length: 7 }, () => Array(24).fill(1)),
});

/** A host, and data whose views are what `views` gives. */
const setup = ({
  views = {},
  settings = {},
  accounts,
  match,
  ...more
} = {}) => {
  const host = fakeHost({
    ...dom,
    ...more,
    plugin,
    settings: {
      source: 'Last.fm',
      period: 'Week',
      homePanel: true,
      onlyOwned: false,
      ...settings,
    },
    accounts: accounts ?? { lastfm: true, listenbrainz: false },
    match:
      match ??
      (async queries =>
        queries.map(({ artist }) =>
          artist === 'Sirenia'
            ? { name: 'Sirenia', mbid: 'own-id', path: ARTIST }
            : undefined,
        )),
  });
  const all = { overview, timeline, clock, ...views };
  const data = createData(host);
  const asked = [];
  data.fetch = async (view, source, period) => {
    asked.push(`${view}:${source.kind}:${period}`);
    return all[view]();
  };
  data.week = async () => all.overview();
  return { host, data, asked };
};

const open = async (options = {}) => {
  const all = setup(options);
  define(all.host, all.data);
  const page = document.createElement('history-page');
  page.params = options.params ?? {};
  document.body.append(page);
  return { ...all, page };
};

const ready = page =>
  until(() => {
    assert.notEqual(page.shadowRoot.querySelector('.overview'), null);
    assert.notEqual(page._found, undefined);
    assert.equal(page.isUpdatePending, false);
  });

afterEach(() => {
  document.body.replaceChildren();
  mock.restoreAll();
});

describe('<history-page>', () => {
  it('shows the change, the plays and a bar per day', async () => {
    const { page } = await open();
    await ready(page);
    assert.deepEqual(text(page, '.change'), ['+12% on last week']);
    assert.deepEqual(text(page, '.highlights .tag'), ['10 plays']);
    assert.deepEqual(text(page, '#ranking-artists + ol .tag'), [
      '10 plays',
      '5 plays',
    ]);
    assert.deepEqual(text(page, '.bars .count'), ['4', '0']);
    assert.match(text(page, '.bars .sr-only')[0], /: 4 scrobbles$/);
    const table = page.shadowRoot.querySelector('table.clock');
    assert.equal(table.querySelectorAll('tbody tr').length, 7);
    assert.equal(table.querySelectorAll('tbody td').length, 7 * 24);
    assert.equal(page.shadowRoot.querySelector('[aria-label="Source"]'), null);
  });

  it('follows the period in the address, else the one set', async () => {
    const { page, asked } = await open({ settings: { period: 'Year' } });
    await ready(page);
    const chosen = '.toggle-group a[aria-current]';
    assert.deepEqual(text(page, chosen), ['Year']);
    page.params = { period: 'month' };
    await until(() => assert.deepEqual(text(page, chosen), ['Month']));
    await until(() => assert.ok(asked.includes('overview:lastfm:month')));
    const links = [...page.shadowRoot.querySelectorAll('nav a')];
    assert.deepEqual(
      links.map(link => link.getAttribute('href')),
      ['week', 'month', 'year', 'all'].map(id => `/plugins/history/${id}`),
    );
  });

  it('switches between two linked accounts', async () => {
    const { page, asked, host } = await open({
      accounts: { lastfm: true, listenbrainz: true },
    });
    await ready(page);
    const pressed = '[aria-label="Source"] [aria-pressed="true"]';
    assert.deepEqual(text(page, pressed), ['Last.fm']);
    page.shadowRoot
      .querySelector('[aria-label="Source"] [aria-pressed="false"]')
      .click();
    await until(() => assert.deepEqual(text(page, pressed), ['ListenBrainz']));
    assert.equal(host.settings.get('source'), 'ListenBrainz');
    assert.ok(asked.includes('overview:listenbrainz:week'));
  });

  it('links what is in the collection, and can leave the rest out', async () => {
    const { page, host } = await open();
    await ready(page);
    const rows = '#ranking-artists + ol li';
    assert.equal(text(page, rows).length, 2);
    const link = page.shadowRoot.querySelector(`${rows} a`);
    assert.equal(link.getAttribute('href'), ARTIST);
    assert.equal(
      link.querySelector('album-art').getAttribute('mbid'),
      'own-id',
    );
    await host.settings.set('onlyOwned', true);
    await until(() => assert.equal(text(page, rows).length, 1));
  });

  it('shows the rankings before the collection has loaded', async () => {
    let answer;
    const { page } = await open({
      match: () => new Promise(resolve => (answer = resolve)),
    });
    await until(() => assert.equal(text(page, '.ranking li').length, 2));
    const art = () => page.shadowRoot.querySelector('.ranking album-art');
    // no art yet: it would be asked for under two names
    assert.equal(art().getAttribute('artist'), '');
    assert.equal(page.shadowRoot.querySelector('.ranking a'), null);
    answer([undefined, undefined]);
    await until(() => assert.equal(art().getAttribute('artist'), 'Sirenia'));
  });

  it('shows an artist by its own name, unless that is turned off', async () => {
    const { page, host } = await open({
      artists: async () => [{ name: 'Unknow' }],
      lastfm: async () => ({
        corrections: { correction: { artist: { name: 'Unknown' } } },
      }),
    });
    const names = () => text(page, '.ranking .name');
    await until(() => assert.deepEqual(names(), ['Sirenia', 'Unknow']));
    await host.settings.set('ownNames', false);
    await until(() => assert.deepEqual(names(), ['Sirenia', 'Unknown']));
  });

  it('looks in the collection again when it was loaded again', async () => {
    const { page, host } = await open();
    await ready(page);
    const before = host.calls.match.length;
    host.emit('library-refresh');
    await until(() => assert.equal(host.calls.match.length, before + 1));
  });

  it('shows one spinner until every view has loaded', async () => {
    let finish;
    const { page } = await open({
      views: { timeline: () => new Promise(resolve => (finish = resolve)) },
    });
    await until(() => assert.ok(finish && page.overview.value));
    await page.updateComplete;
    const spinners = () =>
      page.shadowRoot.querySelectorAll('loading-indicator').length;
    assert.equal(spinners(), 1);
    assert.equal(page.shadowRoot.querySelector('.overview'), null);
    finish(timeline());
    await ready(page);
    assert.equal(spinners(), 0);
  });

  it('keeps a failure in its own view, and tries again', async () => {
    mock.method(console, 'error', () => {});
    let fail = true;
    const { page } = await open({
      views: {
        timeline: () => {
          if (fail) throw new Error('HTTP 502');
          return timeline();
        },
      },
    });
    await ready(page);
    assert.deepEqual(text(page, '.failed p'), [
      'The timeline could not be loaded.',
    ]);
    assert.deepEqual(text(page, '.change'), ['+12% on last week']);
    fail = false;
    page.shadowRoot.querySelector('.failed button').click();
    await until(() => assert.equal(text(page, '.bars .count').length, 2));
  });

  it('shows a kept answer that could not be renewed, marked as such', async () => {
    mock.method(console, 'error', () => {});
    const all = setup({
      views: {
        overview: () => {
          throw new Error('offline');
        },
      },
    });
    const source = { kind: 'lastfm', user: 'lastfm-user' };
    await all.data.cache.write('overview', source, 'week', overview(), 0);
    define(all.host, all.data);
    const page = document.createElement('history-page');
    document.body.append(page);
    await ready(page);
    await until(() =>
      assert.deepEqual(text(page, '.note'), [
        'Could not update; this may be out of date.',
      ]),
    );
  });

  it('says how the Last.fm clock works for a year', async () => {
    const { page } = await open({
      params: { period: 'year' },
      views: { clock: () => ({ counts: [], unsupported: true }) },
    });
    await ready(page);
    assert.deepEqual(text(page, '#clock-title ~ .empty'), [
      'From Last.fm, the listening clock is for a week or a month.',
    ]);
  });

  it('asks to link an account without one', async () => {
    const { page } = await open({
      accounts: { lastfm: false, listenbrainz: false },
    });
    await until(() =>
      assert.match(text(page, '.empty')[0], /Link Last\.fm or ListenBrainz/),
    );
  });

  it('uses the new host after the plugin was started again', async () => {
    const { page, host } = await open();
    await ready(page);
    const again = await open({ settings: { period: 'Month' } });
    await ready(again.page);
    assert.notEqual(again.host, host);
    assert.deepEqual(text(again.page, 'nav a[aria-current]'), ['Month']);
  });
});

describe('This week', () => {
  const draw = options => {
    const { host, data } = setup(options);
    const container = document.createElement('div');
    document.body.append(container);
    const controller = new AbortController();
    renderWeek(host, data, container, controller.signal);
    const week = () => container.querySelector('history-week');
    return { host, container, controller, week };
  };
  const albums = [{ name: 'Riddles', artist: 'Sirenia', plays: 12 }];

  it('holds its place with cards, then shows the week', async () => {
    const { week } = draw({
      views: { overview: () => ({ ...overview(), albums }) },
    });
    await week().updateComplete;
    const loading = week().shadowRoot.querySelector('.cards.loading');
    assert.equal(loading.querySelectorAll('li').length, 3);
    assert.equal(loading.getAttribute('aria-hidden'), 'true');
    assert.equal(loading.querySelector('[href]'), null);

    await until(() =>
      assert.deepEqual(text(week(), '.name'), ['Sirenia', 'Riddles']),
    );
    assert.equal(week().shadowRoot.querySelector('.loading'), null);
    assert.deepEqual(text(week(), '.total'), [
      '112 scrobbles+12% on last week',
    ]);
    assert.equal(
      week().shadowRoot.querySelector('a').getAttribute('href'),
      '/plugins/history/week',
    );
    // the artist is in the collection: its art as the artist page has it
    await until(() =>
      assert.equal(
        week().shadowRoot.querySelector('album-art').getAttribute('mbid'),
        'own-id',
      ),
    );
  });

  it('leaves the album card out without a top album', async () => {
    const { week } = draw();
    await until(() => assert.deepEqual(text(week(), '.name'), ['Sirenia']));
    assert.equal(week().shadowRoot.querySelectorAll('li').length, 2);
  });

  it('leaves its container empty without a week, or when it fails', async () => {
    mock.method(console, 'error', () => {});
    const none = draw({
      views: { overview: () => ({ ...overview(), artists: [] }) },
    });
    const failed = draw({
      views: {
        overview: () => {
          throw new Error('HTTP 502');
        },
      },
    });
    await until(() => {
      assert.equal(none.container.childNodes.length, 0);
      assert.equal(failed.container.childNodes.length, 0);
    });
  });

  it('follows the source, until the panel goes', async () => {
    let plays = 1;
    const { host, week, controller } = draw({
      views: {
        overview: () => ({ ...overview(), scrobbles: plays++ }),
      },
    });
    const total = () => text(week(), '.total strong')[0];
    await until(() => assert.equal(total(), '1'));
    await host.settings.set('source', 'ListenBrainz');
    await until(() => assert.equal(total(), '2'));
    controller.abort();
    await host.settings.set('source', 'Last.fm');
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(plays, 3);
  });
});
