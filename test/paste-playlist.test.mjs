import { dom, until } from './dom.mjs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activate } from '../plugins/paste-playlist/index.js';
import { find, loose } from '../plugins/paste-playlist/find.js';
import { parse } from '../plugins/paste-playlist/parse.js';
import { fakeHost, formatOneId, trackId } from './fake-host.mjs';

/** The first reading of each line, as `Artist / Title`. */
const firsts = text =>
  parse(text).map(
    ({ readings: [first] = [], id, title }) =>
      id ?? (first ? `${first.artist} / ${first.title}` : `? / ${title}`),
  );

describe('reading pasted text', () => {
  it('reads Artist - Title, Title by Artist and tabs', () => {
    assert.deepEqual(
      firsts(
        [
          'Radiohead - Paranoid Android',
          'Daft Punk – One More Time',
          'Karma Police by Radiohead',
          '"Hey Jude" by The Beatles',
          'Muse\tStarlight',
        ].join('\n'),
      ),
      [
        'Radiohead / Paranoid Android',
        'Daft Punk / One More Time',
        'Radiohead / Karma Police',
        'The Beatles / Hey Jude',
        'Muse / Starlight',
      ],
    );
  });

  it('also reads it the other way round', () => {
    const [{ readings }] = parse('Paranoid Android - Radiohead');
    assert.ok(
      readings.some(
        ({ artist, title }) =>
          artist === 'Radiohead' && title === 'Paranoid Android',
      ),
    );
  });

  it('leaves out numbers, lengths, extras and guests', () => {
    const [{ readings }] = parse(
      '01. Muse feat. Someone - Uprising (Live) (5:04)',
    );
    assert.equal(readings[0].title, 'Uprising (Live)');
    assert.ok(
      readings.some(
        ({ artist, title }) => artist === 'Muse' && title === 'Uprising',
      ),
    );
    const [{ readings: remaster }] = parse(
      'The Beatles - Let It Be - Remastered 2009',
    );
    assert.ok(remaster.some(({ title }) => title === 'Let It Be'));
  });

  it('keeps a number that is part of the title', () => {
    assert.deepEqual(
      firsts('Nena - 99 Luftballons\n1979 - Smashing Pumpkins'),
      ['Nena / 99 Luftballons', '1979 / Smashing Pumpkins'],
    );
  });

  it('reads an M3U playlist by its titles, else by its paths', () => {
    assert.deepEqual(
      firsts(
        [
          '#EXTM3U',
          '#EXTINF:383,Radiohead - Paranoid Android',
          'Radiohead/OK Computer/02 Paranoid Android.flac',
          'Music/Muse/Black Holes/02 - Starlight.mp3',
        ].join('\r\n'),
      ),
      ['Radiohead / Paranoid Android', 'Muse / Starlight'],
    );
  });

  it('reads a line after #EXTINF that is not a file as a track', () => {
    assert.deepEqual(
      firsts('#EXTINF:200,Muse - Starlight\nRadiohead - Creep'),
      ['Muse / Starlight', 'Radiohead / Creep'],
    );
  });

  it('reads a PLS playlist by its titles', () => {
    assert.deepEqual(
      firsts(
        '[playlist]\nFile1=a.mp3\nTitle1=Muse - Starlight\nNumberOfEntries=1',
      ),
      ['Muse / Starlight'],
    );
  });

  it('takes the list of track ids that the app used to take', () => {
    assert.deepEqual(firsts('[{ "id": "a" }, "b"]'), ['a', 'b']);
  });

  it('keeps a line with only a title, to search for', () => {
    assert.deepEqual(firsts('Starlight\n\n'), ['? / Starlight']);
  });
});

const track = (id, artist, title) => ({
  id,
  artist,
  albumArtist: artist,
  title,
});

describe('finding pasted tracks', () => {
  it('compares names loosely', () => {
    assert.equal(loose('The Beatles'), loose('beatles'));
    assert.equal(loose('Beyoncé & Jay-Z'), loose('Beyonce and Jay Z'));
    assert.equal(loose('Let It Be (Remastered 2009)'), loose('Let it be'));
  });

  it('asks the collection for every reading at once, and takes the first it has', async () => {
    const host = fakeHost({
      match: async queries =>
        queries.map(({ artist, track: title }) =>
          artist === 'Radiohead' && title === 'Paranoid Android'
            ? track('pa', artist, title)
            : undefined,
        ),
    });
    const results = await find(
      host.library,
      parse('Paranoid Android - Radiohead\nNobody - Nothing'),
    );
    assert.equal(host.calls.match.length, 1);
    assert.deepEqual(
      results.map(({ found }) => found?.id),
      ['pa', undefined],
    );
  });

  it('searches for what the collection does not have by name', async () => {
    const host = fakeHost({
      search: async () => ({
        artists: [],
        albums: [],
        tracks: [
          track('x', 'Other', 'One More Time'),
          track('omt', 'Daft Punk', 'One More Time (Radio Edit)'),
        ],
      }),
    });
    const [{ found }] = await find(
      host.library,
      parse('daft punk - one more time'),
    );
    assert.equal(found?.id, 'omt');
    assert.deepEqual(host.calls.search, ['one more time']);
  });

  it('looks up track ids as they are', async () => {
    const host = fakeHost({
      track: async id => (id === 'a' ? track('a', 'A', 'A') : undefined),
    });
    const results = await find(host.library, parse('["a", "b"]'));
    assert.deepEqual(
      results.map(({ found }) => found?.id),
      ['a', undefined],
    );
  });
  it('finds a track by the id it had before collection format 2', async () => {
    const now = trackId('AA11Aflac');
    const host = fakeHost({
      track: async id => (id === now ? track(now, 'A', 'A') : undefined),
    });
    const results = await find(
      host.library,
      parse(JSON.stringify([{ id: formatOneId('AA11Aflac') }, now])),
    );
    assert.deepEqual(
      results.map(({ found }) => found?.id),
      [now, now],
    );
  });
});

describe('the paste playlist source', () => {
  const setup = async ({ draft } = {}) => {
    const host = fakeHost({
      ...dom,
      match: async queries =>
        queries.map(({ artist, track: title }) =>
          artist === 'Muse' && title === 'Starlight'
            ? track('s', artist, title)
            : undefined,
        ),
    });
    if (draft) await host.storage.set('draft', draft);
    activate(host);
    const shown = [];
    const container = document.createElement('div');
    document.body.append(container);
    await host.calls.playlistSources.paste(container, {
      signal: new AbortController().signal,
      show: async playlist => shown.push(playlist),
    });
    return { host, container, shown };
  };
  const type = (container, selector, value) => {
    const field = container.querySelector(selector);
    field.value = value;
    field.dispatchEvent(new window.Event('input'));
  };

  it('shows what it found while the user types, and keeps the text', async () => {
    const { host, container, shown } = await setup();
    type(container, '#paste-name', 'Mine');
    type(container, 'textarea', 'Muse - Starlight\nNobody - Nothing');
    await until(() => assert.equal(shown.length, 1), 3000);
    assert.deepEqual(shown[0], { name: 'Mine', tracks: ['s'] });
    assert.match(
      container.querySelector('[role="status"]').textContent,
      /Found 1 of 2 tracks/,
    );
    assert.match(
      container.textContent,
      /Nobody - Nothing\s*Not in your collection/,
    );
    assert.deepEqual(host.stored.get('draft'), {
      name: 'Mine',
      text: 'Muse - Starlight\nNobody - Nothing',
    });
  });

  it('shows the kept text again at once', async () => {
    const { container, shown } = await setup({
      draft: { name: '', text: 'Muse - Starlight' },
    });
    assert.equal(container.querySelector('textarea').value, 'Muse - Starlight');
    assert.deepEqual(shown, [{ name: 'Pasted playlist', tracks: ['s'] }]);
  });
});
