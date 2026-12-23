import { dom } from './dom.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterEach, describe, it, mock } from 'node:test';
import {
  compare,
  kinds,
  normalise,
} from '../plugins/missing-albums/compare.js';
import { activate } from '../plugins/missing-albums/index.js';
import { fakeHost } from './fake-host.mjs';

const manifest = JSON.parse(
  await readFile(
    new URL('../plugins/missing-albums/plugin.json', import.meta.url),
  ),
);

const flat = element => element.textContent.replace(/\s+/g, ' ').trim();

/** A release group as the plugin keeps it. */
const group = (id, title, date = '', type = 'Album', secondary = []) => ({
  id,
  title,
  date,
  type,
  secondary,
});

/** The same as MusicBrainz answers it. */
const answered = ({ id, title, date, type, secondary }, credit = ['Band']) => ({
  id,
  title,
  'first-release-date': date,
  'primary-type': type,
  'secondary-types': secondary,
  'artist-credit': credit.map((name, i) => ({
    name,
    joinphrase: i < credit.length - 1 ? ' & ' : '',
  })),
});

const answer = (groups, count = groups.length) => ({
  'release-group-count': count,
  'release-groups': groups,
});

const start = async options => {
  const host = fakeHost({
    ...dom,
    plugin: { id: 'missing-albums', version: '1.0.0' },
    ...options,
  });
  await activate(host);
  return host;
};

const run = async (
  host,
  artist = { name: 'Band', mbid: 'band' },
  signal = new AbortController().signal,
) => {
  host.calls.artistActions.missing.run(artist);
  const dialog = host.calls.dialogs.at(-1);
  const container = document.createElement('div');
  await dialog.render(container, signal);
  return { dialog, container };
};

const titles = container =>
  [...container.querySelectorAll('.row-title')].map(flat);

afterEach(() => mock.restoreAll());

describe('missing-albums: comparing', () => {
  it('ignores case, accents and punctuation, but keeps symbols', () => {
    assert.equal(normalise('Ágætis Byrjun!'), normalise('agætis byrjun'));
    assert.equal(normalise('Rock & Roll'), normalise('Rock and Roll'));
    assert.equal(normalise('( )'), '()');
    assert.notEqual(normalise('ガ'), normalise('カ'));
  });

  it('knows what a release group is', () => {
    assert.deepEqual(kinds(group('a', 'A')), []);
    assert.deepEqual(kinds(group('a', 'A', '', 'Album', ['Soundtrack'])), []);
    assert.deepEqual(kinds(group('a', 'A', '', 'EP', ['Live'])), [
      'ep',
      'live',
    ]);
    assert.deepEqual(kinds(group('a', 'A', '', 'Broadcast', ['Demo'])), [
      'other',
    ]);
  });

  it('finds an edition by the title without its suffix', () => {
    const { owned, unsure } = compare(
      [group('a', 'First')],
      [{ name: 'First (Deluxe Edition)', mbid: 'r1' }],
    );
    assert.deepEqual([...owned], ['a']);
    assert.deepEqual(unsure, []);
  });

  it('takes the nearest year of the same title, and an album first', () => {
    const groups = [
      group('blue', 'Weezer', '1994-05-10'),
      group('green', 'Weezer', '2001-05-15'),
      group('single', 'Creep', '1993', 'Single'),
      group('album', 'Creep', '1993'),
    ];
    const { owned } = compare(groups, [
      { name: 'Weezer', year: 2001 },
      { name: 'Creep', year: 1993 },
    ]);
    assert.deepEqual([...owned], ['green', 'album']);
  });

  it('is unsure of other titles and double ones, until it is told', () => {
    const groups = [
      group('a', 'Same', '1990'),
      group('b', 'Same', '1995'),
      group('c', 'Real title'),
    ];
    const albums = [
      { name: 'Same', year: 1990, mbid: 'r1' },
      { name: 'My title', mbid: 'r2' },
      { name: 'Unknown' },
    ];
    assert.deepEqual(
      compare(groups, albums).unsure.map(({ mbid }) => mbid),
      ['r1', 'r2'],
    );
    const { owned, unsure } = compare(
      groups,
      albums,
      new Map([
        ['r1', 'b'],
        ['r2', null],
      ]),
    );
    assert.deepEqual([...owned], ['b']);
    assert.deepEqual(unsure, []);
  });

  it('takes the id of a release group in the tags', () => {
    const { owned, unsure } = compare(
      [group('c', 'Real title')],
      [{ name: 'My title', mbid: 'c' }],
    );
    assert.deepEqual([...owned], ['c']);
    assert.deepEqual(unsure, []);
  });
});

describe('missing-albums', () => {
  it('defines everything its manifest lists, and nothing else', async () => {
    const { calls } = await start();
    assert.deepEqual(
      Object.keys(calls.artistActions),
      manifest.contributes.artistActions.map(({ id }) => id),
    );
  });

  it('has no button for various artists', async () => {
    const { calls } = await start();
    const { available } = calls.artistActions.missing;
    assert.equal(available({ name: 'Various Artists' }), false);
    assert.equal(available({ name: 'Band' }), true);
  });

  it('lists the albums that are not there, newest first', async () => {
    const host = await start({
      musicbrainz: async () =>
        answer([
          answered(group('old', 'Old', '1990')),
          answered(group('undated', 'Undated')),
          answered(group('here', 'Here', '1995')),
          answered(group('new', 'New', '2001-02-03')),
          answered(group('soon', 'Soon', '2999')),
          answered(group('live', 'Live', '2002', 'Album', ['Live'])),
        ]),
      albums: async () => [{ name: 'here', year: 1995, mbid: 'r1' }],
    });
    const { dialog, container } = await run(host);
    assert.equal(dialog.title, 'Missing from Band');
    assert.deepEqual(titles(container), ['Soon', 'New', 'Old', 'Undated']);
    assert.match(flat(container), /^4 of 5 not in your collection/);
    assert.match(flat(container.querySelector('li')), /Upcoming/);
    assert.equal(
      container.querySelector('a').getAttribute('href'),
      'https://musicbrainz.org/release-group/soon',
    );
    // the titles were enough, and the next time so is what was kept
    assert.equal(host.calls.musicbrainz.length, 1);
    await run(host);
    assert.equal(host.calls.musicbrainz.length, 1);
  });

  it('shows the kinds that are on', async () => {
    const host = await start({
      settings: { live: true },
      musicbrainz: async () =>
        answer([
          answered(group('live', 'Live', '2002', 'Album', ['Live'])),
          answered(group('ep', 'Live EP', '2003', 'EP', ['Live'])),
        ]),
    });
    const { container } = await run(host);
    assert.deepEqual(titles(container), ['Live']);
    assert.equal(flat(container.querySelector('.tag')), 'Live');
  });

  it('reads every page', async () => {
    const host = await start({
      musicbrainz: async (path, { offset }) =>
        answer([answered(group(`g${offset}`, `Album ${offset}`))], 150),
    });
    const { container } = await run(host);
    assert.deepEqual(titles(container), ['Album 0', 'Album 100']);
  });

  it('asks which album one with another title is', async () => {
    const host = await start({
      musicbrainz: async path =>
        path === '/release/r1'
          ? { 'release-group': { id: 'a' } }
          : answer([answered(group('a', 'Real')), answered(group('b', 'B'))]),
      albums: async () => [{ name: 'Mine', mbid: 'r1' }],
    });
    const { container } = await run(host);
    assert.deepEqual(titles(container), ['B']);
    assert.doesNotMatch(flat(container), /Checking/);
    await run(host);
    assert.equal(host.calls.musicbrainz.length, 2);
  });

  it('keeps the list when an album could not be checked', async () => {
    mock.method(console, 'warn', () => {});
    const host = await start({
      musicbrainz: async path => {
        if (path === '/release/r1') throw new Error('offline');
        return answer([answered(group('a', 'Real'))]);
      },
      albums: async () => [{ name: 'Mine', mbid: 'r1' }],
    });
    const { container } = await run(host);
    assert.deepEqual(titles(container), ['Real']);
    assert.match(flat(container), /could be checked/);
    assert.equal(host.stored.has('release:r1'), false);
  });

  it('counts an album that is there under another artist', async () => {
    const host = await start({
      musicbrainz: async () =>
        answer([answered(group('a', 'Together'), ['Band', 'Friend'])]),
      match: async queries =>
        queries.map(({ artist }) => (artist === 'Friend' ? {} : undefined)),
    });
    const { container } = await run(host);
    assert.match(flat(container), /has them all/);
  });

  it('searches an artist without an id, and only takes a sure one', async () => {
    const artists = [
      { id: 'one', name: 'Band' },
      { id: 'tribute', name: 'Band Tribute' },
    ];
    const musicbrainz = async path =>
      path === '/artist' ? { artists } : answer([]);
    const host = await start({ musicbrainz });
    await run(host, { name: 'Band' });
    assert.equal(host.calls.musicbrainz[1].params.artist, 'one');

    artists.push({ id: 'two', name: 'BAND' });
    const unsure = await start({ musicbrainz });
    const { container } = await run(unsure, { name: 'Band' });
    assert.equal(unsure.calls.musicbrainz.length, 1);
    assert.match(flat(container), /more than one/);
  });

  it('says so when MusicBrainz fails', async () => {
    mock.method(console, 'warn', () => {});
    const { container } = await run(await start());
    assert.match(flat(container), /could not be reached/);
  });

  it('stops once closed', async () => {
    const host = await start();
    const { container } = await run(host, undefined, AbortSignal.abort());
    assert.ok(container.querySelector('loading-indicator'));
    assert.equal(host.calls.musicbrainz.length, 0);
  });
});
