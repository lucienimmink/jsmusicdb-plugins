import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { dom, text, until } from './dom.mjs';
import { fakeHost, trackId } from './fake-host.mjs';

const track = (artist, title, more = {}) => ({
  id: trackId(`${artist}|${title}`),
  title,
  artist,
  artists: [artist],
  albumArtist: artist,
  album: 'Record',
  year: 1995,
  number: 1,
  disc: 1,
  duration: 200,
  type: 'flac',
  file: `${artist}/Record/${title}.flac`,
  path: `/letter/X/artist/${artist}/album/Record`,
  ...more,
});
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

describe('new releases', async () => {
  const { activate, albumKey, dateText, readReleases } =
    await import('../plugins/listenbrainz-releases/index.js');
  const release = (name, date, type = 'Album') => ({
    artist_credit_name: 'Band',
    release_name: name,
    release_date: date,
    release_mbid: `id-${name}`,
    release_group_primary_type: type,
  });

  it('gives albums, newest first', async () => {
    let asked;
    globalThis.fetch = async url => {
      asked = new URL(url);
      return Response.json({
        payload: {
          releases: [
            release('Old', '2020-01-01'),
            release('Song', '2020-01-03', 'Single'),
            release('New', '2020-01-02'),
          ],
        },
      });
    };
    assert.deepEqual(await readReleases({ days: 14, upcoming: true }), [
      {
        artist: 'Band',
        album: 'New',
        link: 'https://musicbrainz.org/release/id-New',
        type: 'Album',
        date: '2020-01-02',
      },
      {
        artist: 'Band',
        album: 'Old',
        link: 'https://musicbrainz.org/release/id-Old',
        type: 'Album',
        date: '2020-01-01',
      },
    ]);
    assert.equal(asked.searchParams.get('days'), '14');
  });

  it('shows those by own artists, each once, at home and with the artist', async () => {
    let asked = 0;
    const by = (artist, ...rest) => ({
      ...release(...rest),
      artist_credit_name: artist,
    });
    globalThis.fetch = async () => {
      asked++;
      return Response.json({
        payload: {
          releases: [
            by('Band', 'Title', '2020-01-04'),
            by('Band', 'title', '2020-01-03'),
            by('Band', 'Title', '2020-01-02', 'Single'),
            by('Other', 'Else', '2020-01-01'),
            by('Stranger', 'Unknown', '2020-01-05'),
            by('Band', 'Bought', '2020-01-06'),
            by('Band', 'The Greatest 30 Years on Earth', '2020-01-07'),
          ],
        },
      });
    };
    const host = fakeHost({
      ...dom,
      language: 'en-GB',
      settings: { days: 14, upcoming: true, singles: true },
      match: async queries =>
        queries.map(({ artist, album }) =>
          artist === 'Stranger' || (album && album !== 'Bought')
            ? undefined
            : { path: `/${artist}` },
        ),
      albums: async artist =>
        artist === 'Band'
          ? [{ name: 'The Greatest 30 Years On Earth (Live)' }]
          : [],
    });
    activate(host);
    const show = async (panel, artist) => {
      const container = document.createElement('div');
      await panel(container, host.signal, artist);
      return [...container.querySelectorAll('.row')].map(({ textContent }) =>
        textContent.replace(/\s+/g, ' ').trim(),
      );
    };
    const home = host.calls.homePanels.fresh;
    const page = host.calls.artistPanels.fresh.render;
    assert.deepEqual(await show(home), [
      'title Band Album 3 Jan 2020',
      'Title Band Single 2 Jan 2020',
      'Else Other Album 1 Jan 2020',
    ]);
    assert.deepEqual(await show(page, { path: '/Other' }), [
      'Else Other Album 1 Jan 2020',
    ]);
    assert.deepEqual(await show(page, { path: '/None' }), []);
    assert.equal(asked, 1);
    await host.settings.set('singles', false);
    assert.equal((await show(home)).length, 2);
    // the types are picked from what is there already
    assert.equal(asked, 1);
  });

  it('follows a setting while it shows', async () => {
    const asked = [];
    globalThis.fetch = async url => {
      const days = new URL(url).searchParams.get('days');
      asked.push(days);
      return Response.json({
        payload: {
          releases: [
            release('Song', '2020-01-03', 'Single'),
            ...(days === '30' ? [release('Older', '2020-01-02')] : []),
          ],
        },
      });
    };
    const host = fakeHost({
      ...dom,
      settings: { days: 14, upcoming: true, singles: false },
      match: async queries =>
        queries.map(({ album }) => (album ? undefined : { path: '/band' })),
    });
    activate(host);
    const container = document.createElement('div');
    const gone = new AbortController();
    await host.calls.homePanels.fresh(container, gone.signal);
    const titles = () =>
      [...container.querySelectorAll('.row-title')].map(
        ({ textContent }) => textContent,
      );
    const shows = expected => until(() => assert.deepEqual(titles(), expected));
    assert.equal(container.childNodes.length, 0);
    await host.settings.set('singles', true);
    await shows(['Song']);
    await host.settings.set('days', 29);
    await host.settings.set('days', 30);
    await shows(['Song', 'Older']);
    assert.deepEqual(asked, ['14', '30']);
    await host.settings.set('singles', false);
    await shows(['Older']);
    gone.abort();
    await host.settings.set('singles', true);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(titles(), ['Older']);
  });

  it('leaves out compilations and various artists, unless asked', async () => {
    globalThis.fetch = async () =>
      Response.json({
        payload: {
          releases: [
            release('Own', '2020-01-04'),
            {
              ...release('Best of', '2020-01-03'),
              release_group_secondary_type: 'Compilation',
            },
            {
              ...release('Hits', '2020-01-02'),
              artist_credit_name: 'Various Artists',
            },
            {
              ...release('Sampler', '2020-01-01'),
              artist_credit_name: 'Verschiedene',
              artist_mbids: ['89ad4ac3-39f7-470e-963a-56509c546377'],
            },
          ],
        },
      });
    const names = async compilations =>
      (await readReleases({ days: 14, upcoming: true, compilations })).map(
        ({ album }) => album,
      );
    assert.deepEqual(await names(false), ['Own']);
    assert.deepEqual(await names(true), ['Own', 'Best of', 'Hits', 'Sampler']);
  });

  it('takes editions of an album for the same one', () => {
    const same = (a, b) => assert.equal(albumKey(a), albumKey(b));
    same('The Greatest 30 Years on Earth (live)', 'Greatest 30 years on Earth');
    same(
      'Ágætis byrjun [Deluxe Edition] (Remastered 2015)',
      'Agaetis Byrjun'.replace('ae', 'æ'),
    );
    same('Hope & Glory - EP', 'Hope and glory');
    const other = (a, b) => assert.notEqual(albumKey(a), albumKey(b));
    other('Songs (Part 1)', 'Songs (Part 2)');
    other('Songs (Live at Wembley)', 'Songs');
    other('Songs (Remixes)', 'Songs');
    other('+', '-');
    assert.equal(albumKey('(Live)'), 'live');
  });

  it('says when it comes out', () => {
    const now = new Date(2026, 11, 31, 23, 30);
    const says = date => dateText(date, 'en-GB', now);
    assert.equal(says('2026-12-30'), 'Yesterday');
    assert.equal(says('2026-12-31'), 'Today');
    assert.equal(says('2027-01-01'), 'Tomorrow');
    assert.equal(says('2027-01-08'), '8 Jan 2027');
  });

  it('says what each release is', async () => {
    const types = [
      ['Album', undefined, 'Album'],
      ['Album', 'Compilation', 'Compilation'],
      ['Album', 'Live', 'Live album'],
      ['Album', 'Soundtrack', 'Soundtrack'],
      ['Single', 'Remix', 'Single'],
      ['EP', undefined, 'EP'],
      [undefined, undefined, undefined],
    ];
    globalThis.fetch = async () =>
      Response.json({
        payload: {
          releases: types.map(([primary, secondary], i) => ({
            ...release(`R${i}`, '2020-01-01'),
            release_group_primary_type: primary,
            release_group_secondary_type: secondary,
          })),
        },
      });
    const all = { days: 14, upcoming: true, singles: true, compilations: true };
    assert.deepEqual(
      (await readReleases(all)).map(({ type }) => type),
      types.map(([, , type]) => type),
    );
  });
});

describe('own album art', async () => {
  const { activate, fillIn } = await import('../plugins/own-art/index.js');

  it('fills in the address, and needs all that is in it', () => {
    const query = { artist: 'AC/DC', album: 'Back in Black' };
    assert.equal(
      fillIn('https://me.example/{artist}/{album}-{size}.jpg', query),
      'https://me.example/AC%2FDC/Back%20in%20Black-{size}.jpg',
    );
    assert.equal(fillIn('https://me.example/{mbid}.jpg', query), undefined);
    assert.equal(fillIn('http://me.example/{album}.jpg', query), undefined);
    assert.equal(fillIn('', query), undefined);
  });

  it('gives only art that is there, to show from its own address', async () => {
    const host = fakeHost({
      settings: { album: 'https://me.example/{size}/{album}.jpg', artist: '' },
    });
    const asked = [];
    activate(host, async url => {
      asked.push(url);
      return url.includes('Here');
    });
    const { find } = host.calls.artSources.own;
    const { signal } = host;
    assert.deepEqual(await find({ artist: 'A', album: 'Here', signal }), {
      url: 'https://me.example/{size}/Here.jpg',
      direct: true,
    });
    assert.equal(await find({ artist: 'A', album: 'Gone', signal }), undefined);
    assert.equal(await find({ artist: 'A', signal }), undefined);
    assert.deepEqual(asked, [
      'https://me.example/400/Here.jpg',
      'https://me.example/400/Gone.jpg',
    ]);
  });
});

describe('radio', async () => {
  const { activate } = await import('../plugins/radio/index.js');
  const { spread } = await import('../plugins/radio/pick.js');
  const songs = ['A', 'B', 'C'].flatMap(artist =>
    Array.from({ length: 10 }, (_, i) => track(artist, `${artist}${i}`)),
  );
  const library = {
    lastfm: async method =>
      method === 'track.getSimilar'
        ? {
            similartracks: {
              track: [
                ...songs.map(({ title, artist }) => ({
                  name: title,
                  artist: { name: artist },
                })),
                { name: 'Not here', artist: { name: 'Z' } },
              ],
            },
          }
        : {},
    match: async queries =>
      queries.map(({ artist, track: title }) =>
        songs.find(song => song.artist === artist && song.title === title),
      ),
    albums: async () => [
      { artist: 'A', name: 'Record', year: 1995 },
      { artist: 'B', name: 'Record', year: 2005 },
    ],
    tracks: async artist => songs.filter(song => song.artist === artist),
  };

  it('starts with the track, and goes on by itself without repeats', async () => {
    const host = fakeHost(library);
    activate(host);
    await host.calls.trackActions.start.run(songs[0]);
    const [{ ids, options }] = host.calls.played;
    assert.equal(ids[0], songs[0].id);
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(options, {
      name: `Radio: ${songs[0].title}`,
      continueWith: 'similar',
    });
    // all have played now
    const next = await host.calls.queueProviders.similar.next({
      tracks: songs,
      max: 10,
    });
    assert.deepEqual(next.tracks, []);
  });

  it('says so when nothing goes with it', async () => {
    const host = fakeHost({ lastfm: async () => ({}) });
    activate(host);
    await host.calls.trackActions.start.run(songs[0]);
    assert.equal(host.calls.played.length, 0);
    assert.match(host.calls.notify.at(-1), /Nothing in your collection/);
  });

  it('picks music of the decade', async () => {
    const host = fakeHost(library);
    activate(host);
    const next = await host.calls.queueProviders.decade.next({
      tracks: [track('Q', 'Q', { year: 1999 })],
      max: 10,
    });
    assert.equal(next.name, 'Music from the 1990s');
    assert.equal(next.tracks.length, 2);
    assert.ok(songs.slice(0, 10).some(({ id }) => id === next.tracks[0]));
  });

  it('keeps tracks of one artist apart', () => {
    const by = artist => ({ artist });
    assert.deepEqual(
      spread([by('a'), by('a'), by('b'), by('b')]).map(({ artist }) => artist),
      ['a', 'b', 'a', 'b'],
    );
  });
});

describe('radio by preference and artist radio', async () => {
  const { activate } = await import('../plugins/radio/index.js');
  const { createStations, rotationFor } =
    await import('../plugins/radio/stations.js');
  // 30 artists with 6 tracks each; Last.fm does not know the last one
  const names = Array.from({ length: 30 }, (_, i) => `Artist ${i}`);
  const songs = names.flatMap(artist =>
    Array.from({ length: 6 }, (_, i) =>
      track(artist, `Song ${i}`, { duration: i === 5 ? 800 : 200 }),
    ),
  );
  const byId = Object.fromEntries(songs.map(song => [song.id, song]));
  const artistsOf = ids => ids.map(id => byId[id].artist);
  const collection = {
    lastfm: async (method, { artist }) => {
      if (method === 'user.getTopArtists') {
        const artists = ['Not here', ...names.slice(0, 25)];
        return { topartists: { artist: artists.map(name => ({ name })) } };
      }
      if (artist === names.at(-1)) throw new Error('unknown artist');
      if (method === 'artist.getSimilar') {
        const at = names.indexOf(artist);
        const near = [1, 2, 3, 4, 5, 6, 7].map(i => names[(at + i) % 29]);
        return { similarartists: { artist: near.map(name => ({ name })) } };
      }
      const own = songs.filter(song => song.artist === artist);
      return {
        toptracks: {
          track: own.map(({ title }) => ({ name: title })),
        },
      };
    },
    match: async queries =>
      queries.map(({ artist, track: title }) =>
        title
          ? songs.find(song => song.artist === artist && song.title === title)
          : names.includes(artist)
            ? { name: artist }
            : undefined,
      ),
    artists: async () => names.map(name => ({ name })),
    albums: async artist => [{ artist, name: 'Record' }],
    tracks: async artist => songs.filter(song => song.artist === artist),
  };
  const choose = async (host, id, max = 20) => {
    const container = document.createElement('div');
    const shown = [];
    await host.calls.playlistSources[id](container, {
      signal: host.signal,
      max,
      show: async playlist => shown.push(playlist),
    });
    return { container, shown };
  };

  it('gives every third track to the favourites', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 11].map(rotationFor), [
      'high',
      'low',
      'low',
      'high',
      'low',
      'medium',
      'high',
      'medium',
    ]);
  });

  it('follows the rotation, without repeats', async () => {
    const host = fakeHost(collection);
    const { name, tracks } = await createStations(host).byPreference({
      max: 20,
    });
    assert.equal(name, 'Radio based on what lastfm-user listened to lately');
    assert.equal(tracks.length, 20);
    assert.equal(new Set(tracks).size, 20);
    artistsOf(tracks).forEach((artist, i) => {
      const at = names.indexOf(artist);
      const rotation = at < 10 ? 'high' : at < 25 ? 'medium' : 'low';
      assert.equal(rotation, rotationFor(i + 1));
      if (rotation !== 'high') assert.ok(byId[tracks[i]].duration <= 360);
    });
  });

  it('goes on with other artists once a rotation has no tracks left', async () => {
    const host = fakeHost(collection);
    const { tracks } = await createStations(host).byPreference({ max: 1000 });
    // the long track of medium and low artists does not fit
    assert.ok(tracks.length > 100 && tracks.length <= 160);
    assert.equal(new Set(tracks).size, tracks.length);
  });

  it('starts with the artist, and goes from one to a similar one', async () => {
    const host = fakeHost(collection);
    const { name, tracks } = await createStations(host).byArtist('Artist 3', {
      max: 25,
    });
    assert.equal(name, 'Artist radio for Artist 3');
    assert.equal(tracks.length, 25);
    const artists = artistsOf(tracks);
    assert.equal(artists[0], 'Artist 3');
    artists.slice(1).forEach((artist, i) => {
      const step = names.indexOf(artist) - names.indexOf(artists[i]);
      assert.ok((step + 29) % 29 <= 7, `${artists[i]} to ${artist}`);
      assert.ok(!artists.slice(Math.max(0, i - 4), i + 1).includes(artist));
    });
  });

  it('goes back to an earlier artist at a dead end', async () => {
    const host = fakeHost({
      ...collection,
      // everyone is like Artist 1 and 2, who are like no one else
      lastfm: async (method, params) =>
        method === 'artist.getSimilar'
          ? {
              similarartists: {
                artist:
                  params.artist === 'Artist 0'
                    ? [{ name: 'Artist 1' }, { name: 'Artist 2' }]
                    : [],
              },
            }
          : collection.lastfm(method, params),
    });
    const { tracks } = await createStations(host).byArtist('Artist 0', {
      max: 25,
    });
    // the 5 short tracks of each
    assert.equal(tracks.length, 11);
  });

  it('plays an artist Last.fm does not know, and ends there', async () => {
    const host = fakeHost(collection);
    const { tracks } = await createStations(host).byArtist('Artist 29', {
      max: 25,
    });
    assert.deepEqual(artistsOf(tracks), ['Artist 29']);
  });

  it('stops with what it has when it takes too long', async () => {
    mock.timers.enable({ apis: ['Date'] });
    const host = fakeHost({
      ...collection,
      lastfm: async (...args) => {
        mock.timers.tick(10_000);
        return collection.lastfm(...args);
      },
    });
    const { tracks } = await createStations(host).byArtist('Artist 3', {
      max: 25,
    });
    assert.ok(tracks.length > 0 && tracks.length < 6);
  });

  it('starts artist radio from the menu, and more of it follows', async () => {
    const host = fakeHost(collection);
    activate(host);
    await host.calls.trackActions.artist.run(songs[0]);
    const [{ ids, options }] = host.calls.played;
    assert.equal(ids.length, 50);
    assert.deepEqual(options, {
      name: 'Artist radio for Artist 0',
      continueWith: 'artist',
    });
    const next = await host.calls.queueProviders.artist.next({
      tracks: ids.map(id => byId[id]),
      max: 5,
    });
    assert.equal(next.name, 'Artist radio for Artist 0');
    assert.equal(next.tracks.length, 5);
  });

  it('shows the radio by preference, and only with a Last.fm account', async () => {
    const host = fakeHost({ ...dom, ...collection });
    activate(host);
    assert.deepEqual(host.calls.hidden, { artist: false, preference: false });
    const { shown, container } = await choose(host, 'preference');
    assert.equal(shown[0].tracks.length, 20);
    assert.equal(shown[0].continueWith, 'preference');
    assert.match(container.textContent, /20 tracks from your collection/);

    const without = fakeHost({ ...collection, accounts: { lastfm: false } });
    activate(without);
    assert.equal(without.calls.hidden.preference, true);
  });

  it('makes the radio of the artist chosen last', async () => {
    const host = fakeHost({ ...dom, ...collection });
    activate(host);
    const { shown, container } = await choose(host, 'artist');
    assert.equal(shown.length, 0);
    const select = container.querySelector('select');
    assert.equal(select.options.length, 31);
    for (const artist of ['Artist 1', 'Artist 2']) {
      select.value = artist;
      select.dispatchEvent(new window.Event('change'));
    }
    await until(() => assert.ok(shown.length));
    assert.deepEqual(
      shown.map(({ name }) => name),
      ['Artist radio for Artist 2'],
    );
    assert.match(container.textContent, /20 tracks from your collection/);
  });

  it('offers to try again when Last.fm fails', async () => {
    const error = console.error;
    console.error = () => {};
    let fails = true;
    const host = fakeHost({
      ...dom,
      ...collection,
      lastfm: async (...args) => {
        if (fails) throw new Error('offline');
        return collection.lastfm(...args);
      },
    });
    activate(host);
    const { shown, container } = await choose(host, 'preference');
    console.error = error;
    assert.match(container.textContent, /could not be made/);
    fails = false;
    container.querySelector('button').click();
    await until(() => assert.ok(shown.length));
    assert.equal(shown[0].tracks.length, 20);
  });
});

describe('AutoEQ', async () => {
  const { activate } = await import('../plugins/autoeq/index.js');
  const { parseIndex, search } = await import('../plugins/autoeq/profiles.js');
  const INDEX = [
    '# Index',
    '- [Sennheiser HD 600](./a/over-ear/Sennheiser%20HD%20600) by a',
    '- [Sennheiser HD 600 (2020)](./b/x/Sennheiser%20HD%20600%20(2020)) by b on GRAS',
    '- [Evil](./../../x) by c',
  ].join('\n');

  it('reads and searches the list', () => {
    const profiles = parseIndex(INDEX);
    assert.deepEqual(profiles[1], {
      name: 'Sennheiser HD 600 (2020)',
      path: 'b/x/Sennheiser%20HD%20600%20(2020)',
      by: 'b on GRAS',
    });
    assert.equal(profiles.length, 2);
    assert.equal(search(profiles, 'hd 600 senn').length, 2);
    assert.equal(search(profiles, 'sennheiser hd 600')[0].by, 'a');
    assert.deepEqual(search(profiles, ' '), []);
  });

  it('sets the equalizer for the chosen headphones, and removes it', async () => {
    const urls = [];
    globalThis.fetch = async url => {
      urls.push(url);
      return new Response(url.endsWith('INDEX.md') ? INDEX : 'Preamp: -6 dB');
    };
    const host = fakeHost({ ...dom, plugin: { id: 'autoeq' } });
    host.equalizer.parse = () => ({
      name: 'x',
      preamp: -6,
      bands: [],
      notes: [],
    });
    await activate(host);
    assert.equal(host.calls.subtitles.headphones, 'None chosen');
    await host.calls.settingsPages.headphones.load();
    const page = document.createElement('autoeq-headphones');
    document.body.append(page);
    await until(() => assert.ok(page._profiles));
    const input = page.shadowRoot.querySelector('input');
    input.value = 'hd 600';
    input.dispatchEvent(new window.Event('input'));
    await page.updateComplete;
    assert.deepEqual(text(page, '.row-title'), [
      'Sennheiser HD 600',
      'Sennheiser HD 600 (2020)',
    ]);
    page.shadowRoot.querySelector('.btn').click();
    await until(() =>
      assert.equal(text(page, '.btn-destructive')[0], 'Remove'),
    );
    assert.equal(
      urls.at(-1),
      'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/a/over-ear/Sennheiser%20HD%20600/Sennheiser%20HD%20600%20ParametricEQ.txt',
    );
    assert.equal(host.equalizer.enabled, true);
    assert.equal(host.equalizer.active().name, 'Sennheiser HD 600');
    assert.equal(host.equalizer.active().preamp, -6);
    page.shadowRoot.querySelector('.btn-destructive').click();
    await until(() => assert.equal(text(page, '.btn-destructive').length, 0));
    assert.equal(host.equalizer.presets().length, 1);
    page.remove();
  });
});

describe('smart playlists', async () => {
  const { activate } = await import('../plugins/smart-playlists/index.js');
  const { EMPTY, pick } = await import('../plugins/smart-playlists/rules.js');
  const all = [
    track('Björk', 'Hyperballad', { year: 1995, duration: 321 }),
    track('Muse', 'Starlight', { year: 2006, duration: 240, type: 'mp3' }),
    track('Yes', 'Close to the Edge', { year: 1972, duration: 1122 }),
    track('Nobody', 'No year', { year: undefined }),
  ];
  const titles = rules =>
    pick(all, { ...EMPTY, order: 'oldest', ...rules }, 1).tracks.map(
      ({ title }) => title,
    );

  it('picks by its rules', () => {
    assert.deepEqual(titles({ artist: 'bjork, yes' }), [
      'Close to the Edge',
      'Hyperballad',
    ]);
    assert.deepEqual(titles({ from: '1990', to: '1999' }), ['Hyperballad']);
    assert.deepEqual(titles({ longer: '10' }), ['Close to the Edge']);
    assert.deepEqual(titles({ type: 'mp3' }), ['Starlight']);
    assert.deepEqual(titles({}), []);
    assert.equal(titles({ from: '1900', limit: '2' }).length, 2);
  });

  it('shuffles the same way until it is asked to again', () => {
    const many = Array.from({ length: 50 }, (_, i) => track('A', `t${i}`));
    const ids = seed =>
      pick(many, { ...EMPTY, artist: 'a' }, seed)
        .tracks.map(({ id }) => id)
        .join();
    assert.equal(ids(1), ids(1));
    assert.notEqual(ids(1), ids(2));
  });

  for (const [name, tracks] of [
    ['all at once', async artist => (artist ? [] : all)],
    [
      'album by album in an older app',
      async artist => {
        if (!artist) throw new Error('no artist');
        return all.filter(song => song.artist === artist);
      },
    ],
  ]) {
    it(`shows the playlist, reading ${name}`, async () => {
      const host = fakeHost({
        ...dom,
        tracks,
        albums: async () =>
          all.map(({ artist, album }) => ({ artist, name: album })),
      });
      activate(host);
      const container = document.createElement('div');
      const shown = [];
      await host.calls.playlistSources.smart(container, {
        signal: host.signal,
        show: async playlist => shown.push(playlist),
      });
      assert.equal(shown[0].name, 'The nineties');
      assert.deepEqual(shown[0].tracks, [all[0].id]);
      const artist = container.querySelector('#smart-artist');
      artist.value = 'muse';
      artist.dispatchEvent(new window.Event('input'));
      await until(() => assert.equal(shown.length, 2));
      assert.deepEqual(shown[1].tracks, []);
      assert.equal(host.stored.get('playlists')[0].artist, 'muse');
    });
  }
});

describe('on this day', async () => {
  const { activate } = await import('../plugins/on-this-day/index.js');
  const { earlier } = await import('../plugins/on-this-day/days.js');

  it('has no 29 February in most years', () => {
    assert.equal(earlier(new Date(2028, 1, 29), 1), undefined);
    assert.ok(earlier(new Date(2028, 1, 29), 4));
  });

  it('shows the top album of each earlier year, once a day read', async () => {
    const year = new Date().getFullYear();
    const listen = album => ({
      artist: { '#text': 'Band' },
      album: { '#text': album },
      date: { uts: '1' },
    });
    const host = fakeHost({
      ...dom,
      lastfm: async (_method, { from }) => {
        const then = new Date(Number(from) * 1000).getFullYear();
        return {
          recenttracks: {
            track:
              then === year - 2
                ? [listen('One'), listen('Two'), listen('Two')]
                : [],
          },
        };
      },
      match: async queries =>
        queries.map(({ album }) =>
          album === 'Two' ? { path: '/two' } : undefined,
        ),
    });
    activate(host);
    assert.equal(host.calls.hidden.today, false);
    const draw = async () => {
      const container = document.createElement('div');
      await host.calls.homePanels.today(container, host.signal);
      return container;
    };
    const container = await draw();
    const asked = host.calls.lastfm.length;
    assert.equal(container.querySelectorAll('.row').length, 1);
    assert.equal(container.querySelector('a').getAttribute('href'), '/two');
    assert.match(
      container.textContent.replace(/\s+/g, ' '),
      /Two Band · 2 years ago · 3 tracks that day/,
    );
    await draw();
    assert.equal(host.calls.lastfm.length, asked);
  });

  it('reads ListenBrainz without Last.fm', async () => {
    const host = fakeHost({
      ...dom,
      accounts: { lastfm: false, listenbrainz: true },
      listenbrainz: async (_path, { max_ts }) => ({
        payload: {
          listens: [
            {
              listened_at: Number(max_ts) - 60,
              track_metadata: { artist_name: 'Band', release_name: 'One' },
            },
            {
              listened_at: Number(max_ts) - 90_000,
              track_metadata: { artist_name: 'Band', release_name: 'Before' },
            },
          ],
        },
      }),
    });
    activate(host);
    const container = document.createElement('div');
    await host.calls.homePanels.today(container, host.signal);
    assert.equal(container.querySelectorAll('.row').length, 5);
    assert.doesNotMatch(container.textContent, /Before/);
  });
});

describe('forgotten albums', async () => {
  const { activate } = await import('../plugins/forgotten-albums/index.js');
  const { ofTheDay } = await import('../plugins/forgotten-albums/forgotten.js');

  it('shows albums of the collection that did not play lately', async () => {
    const album = (name, playcount) => ({
      name,
      artist: { name: 'Band' },
      playcount: String(playcount),
    });
    const host = fakeHost({
      ...dom,
      settings: { count: 4, plays: 20 },
      lastfm: async (_method, { period }) => ({
        topalbums: {
          album:
            period === 'overall'
              ? [
                  album('Still loved (Deluxe)', 90),
                  album('Forgotten', 80),
                  album('Not owned', 70),
                  album('Hardly', 3),
                ]
              : [album('Still loved', 9)],
        },
      }),
      match: async queries =>
        queries.map(({ artist, album: name }) =>
          name === 'Not owned' ? undefined : { artist, name, path: `/${name}` },
        ),
    });
    activate(host);
    const container = document.createElement('div');
    await host.calls.homePanels.forgotten(container, host.signal);
    const links = [...container.querySelectorAll('a')];
    assert.deepEqual(
      links.map(link => link.getAttribute('href')),
      ['/Forgotten'],
    );
  });

  it('shows others the next day', () => {
    const albums = [1, 2, 3, 4, 5];
    const one = ofTheDay(albums, 2, new Date(2027, 0, 1));
    const two = ofTheDay(albums, 2, new Date(2027, 0, 2));
    assert.equal(one.length, 2);
    assert.ok(two.every(item => !one.includes(item)));
  });
});

describe('sleep timer', async () => {
  const { activate } = await import('../plugins/sleep-timer/index.js');
  const { createTimer } = await import('../plugins/sleep-timer/timer.js');
  const start = () => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    const volume = { available: true, canMute: true, level: 0.8, muted: false };
    const player = { state: 'playing', time: 0 };
    const host = fakeHost({ ...dom, settings: { fade: true }, volume, player });
    return { host, volume, player };
  };
  /** Lets what was started by a timer finish. */
  const settle = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it('fades out, stops, and gives the volume back', async () => {
    const { host, volume } = start();
    const timer = createTimer(host);
    timer.set(Date.now() + 15 * 60_000);
    mock.timers.tick(14 * 60_000);
    assert.equal(volume.level, 0.8);
    mock.timers.tick(40_000);
    mock.timers.tick(10_000);
    assert.ok(volume.level < 0.5, `${volume.level}`);
    assert.equal(host.calls.paused, 0);
    mock.timers.tick(10_000);
    await settle();
    assert.equal(host.calls.paused, 1);
    assert.equal(volume.level, 0.8);
    assert.equal(timer.state(), undefined);
  });

  it('stops just before the track ends, also after a skip', async () => {
    const { host } = start();
    const timer = createTimer(host);
    timer.set('track');
    host.emitPlayer('progress', { position: 99, duration: 100 });
    host.emitPlayer('track-change', {});
    mock.timers.tick(2000);
    assert.equal(host.calls.paused, 0);
    host.emitPlayer('progress', { position: 99, duration: 100 });
    mock.timers.tick(700);
    assert.equal(host.calls.paused, 1);
  });

  it('gives the volume back when it is turned off while it fades', async () => {
    const { host, volume } = start();
    const timer = createTimer(host);
    timer.set(Date.now() + 15_000);
    mock.timers.tick(0);
    mock.timers.tick(10_000);
    assert.ok(volume.level < 0.8);
    timer.clear();
    await settle();
    mock.timers.tick(60_000);
    assert.equal(volume.level, 0.8);
    assert.equal(host.calls.paused, 0);
  });

  it('is set in its dialog', () => {
    const { host } = start();
    let closed = 0;
    host.dialog.open = options => {
      host.calls.dialogs.push(options);
      return { close: () => closed++ };
    };
    activate(host);
    host.calls.nowPlayingActions.sleep.run();
    const container = document.createElement('div');
    host.calls.dialogs[0].render(container, host.signal);
    const rows = [...container.querySelectorAll('button.row')];
    assert.equal(rows.length, 6);
    rows[1].click();
    assert.equal(closed, 1);
    assert.deepEqual(host.calls.notify, ['The music stops in 30 minutes']);
    host.abort();
  });
});

describe('collection check', async () => {
  const { activate } = await import('../plugins/collection-check/index.js');
  const { check, missingNumbers } =
    await import('../plugins/collection-check/checks.js');
  const album = (artist, name, folder, numbers, more = {}) =>
    numbers.map(number =>
      track(artist, `${folder}${number}`, {
        album: name,
        number,
        path: `/${artist}/${name}?id=${folder}${number}`,
        file: `${folder}/${number}.x`,
        mbid: 'id',
        ...more,
      }),
    );
  const all = [
    ...album('Band', 'One', 'flac/One', [1, 2, 3]),
    ...album('Band', 'One (Deluxe Edition)', 'mp3/One', [1, 2, 4], {
      type: 'mp3',
    }),
    ...album('Band', 'Two', 'Two/CD1', [1, 2]),
    ...album('Band', 'Two', 'Two/CD2', [1, 2], { disc: 2 }),
    ...album('Other', 'Three', 'Three', [1], {
      year: undefined,
      mbid: undefined,
    }),
    ...album('Other', 'Three', 'Three', [2], { type: 'mp3' }),
  ];

  it('finds what may be wrong', () => {
    const found = Object.fromEntries(
      check(all).map(({ id, rows }) => [
        id,
        rows.map(({ name, detail }) => `${name}: ${detail}`),
      ]),
    );
    assert.deepEqual(found, {
      twice: [
        'One: 3 tracks, FLAC, 1995',
        'One (Deluxe Edition): 3 tracks, MP3, 1995',
      ],
      gaps: ['One (Deluxe Edition): Not there: 3'],
      year: ['Three: FLAC, MP3'],
      mixed: ['Three: 1 FLAC, 1 MP3'],
      musicbrainz: [],
    });
  });

  it('does not take 101, 102 for gaps', () => {
    assert.deepEqual(missingNumbers([{ number: 101 }, { number: 102 }]), []);
  });

  it('shows a check by its address', async () => {
    const host = fakeHost({
      ...dom,
      plugin: { id: 'collection-check' },
      tracks: async () => all,
    });
    activate(host);
    await host.calls.pages['/{:check}?'].load();
    const page = document.createElement('collection-check-page');
    page.params = { check: 'mixed' };
    document.body.append(page);
    await until(() => assert.deepEqual(text(page, '.row-title'), ['Three']));
    assert.equal(text(page, '[aria-current]')[0], 'Mixed types (1)');
    page.remove();
  });
});

describe('playlists of Last.fm and ListenBrainz', async () => {
  const lastfmPlaylists = await import('../plugins/lastfm-playlists/index.js');
  const listenbrainzPlaylists =
    await import('../plugins/listenbrainz-playlists/index.js');
  // by title, so that two names can be one track
  const match = async queries =>
    queries.map(({ track }) => {
      const id = track.replace(' (Remastered)', '');
      return id === 'Missing' ? undefined : { id };
    });
  const choose = async (host, id) => {
    const container = document.createElement('div');
    const shown = [];
    await host.calls.playlistSources[id](container, {
      signal: host.signal,
      max: 30,
      show: async playlist => shown.push(playlist),
    });
    return { shown, container };
  };
  const song = (name, playcount) => ({
    name,
    artist: { name: 'Band' },
    playcount,
  });

  it('shows the most played tracks once, with all their plays', async () => {
    const host = fakeHost({
      ...dom,
      match,
      lastfm: async () => ({
        toptracks: {
          track: [
            song('Two', '12'),
            song('Missing', '9'),
            song('One', '4'),
            song('One (Remastered)', '3'),
          ],
        },
      }),
    });
    lastfmPlaylists.activate(host);
    const { shown, container } = await choose(host, 'top');
    assert.deepEqual(shown, [
      {
        name: 'Most played tracks by lastfm-user in the last 3 months',
        tracks: ['Two', 'One'],
        plays: { Two: 12, One: 7 },
        continueWith: 'top',
      },
    ]);
    assert.match(container.textContent, /2 of 4 tracks are in your collection/);
    assert.equal(host.calls.lastfm[0].params.limit, '30');
    const next = await host.calls.queueProviders.top.next({ max: 10 });
    assert.deepEqual(next.tracks, ['Two', 'One']);
    assert.equal(host.calls.lastfm[1].params.limit, '10');
  });

  it('shows loved tracks, also when there is only one', async () => {
    const host = fakeHost({
      ...dom,
      match,
      lastfm: async () => ({ lovedtracks: { track: song('One') } }),
    });
    lastfmPlaylists.activate(host);
    const { shown } = await choose(host, 'loved');
    assert.deepEqual(shown[0].tracks, ['One']);
    assert.equal('plays' in shown[0], false);
  });

  it('offers to try again when Last.fm fails', async () => {
    const error = console.error;
    console.error = () => {};
    let fails = true;
    const host = fakeHost({
      ...dom,
      match,
      lastfm: async () => {
        if (fails) throw new Error('down');
        return { lovedtracks: { track: [song('One')] } };
      },
    });
    lastfmPlaylists.activate(host);
    const { shown, container } = await choose(host, 'loved');
    console.error = error;
    assert.equal(shown.length, 0);
    fails = false;
    container.querySelector('button').click();
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(shown.length, 1);
  });

  it('plays the newest Weekly Jams', async () => {
    const made = (title, date, id) => ({
      playlist: {
        title,
        date,
        identifier: `https://listenbrainz.org/playlist/${id}/`,
      },
    });
    const host = fakeHost({
      ...dom,
      match,
      listenbrainz: async path =>
        path.startsWith('/user/')
          ? {
              playlists: [
                made('Weekly Jams, old', '2026-12-07', 'old'),
                made('Weekly Exploration', '2026-12-21', 'other'),
                made('Weekly Jams, new', '2026-12-14', 'new'),
              ],
            }
          : {
              playlist: {
                title: 'Weekly Jams, new',
                track: [
                  { title: 'Two', creator: 'Band' },
                  { title: 'Missing', creator: 'Band' },
                ],
              },
            },
    });
    listenbrainzPlaylists.activate(host);
    const { shown } = await choose(host, 'weekly-jams');
    assert.deepEqual(
      host.calls.listenbrainz.map(({ path }) => path),
      ['/user/listenbrainz-user/playlists/createdfor', '/playlist/new'],
    );
    assert.equal(shown[0].name, 'Weekly Jams, new');
    assert.deepEqual(shown[0].tracks, ['Two']);
  });

  it('hides without the account', () => {
    const host = fakeHost({ accounts: { lastfm: false, listenbrainz: false } });
    lastfmPlaylists.activate(host);
    listenbrainzPlaylists.activate(host);
    assert.deepEqual(host.calls.hidden, {
      loved: true,
      top: true,
      'weekly-jams': true,
    });
  });
});
