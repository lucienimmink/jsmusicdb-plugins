import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { createLookup } from '../plugins/biography/lookup.js';
import { fakeHost } from './fake-host.mjs';

const radiohead = { name: 'Radiohead', albums: 9, path: '/x' };
const okComputer = {
  name: 'OK Computer',
  artist: 'Radiohead',
  year: 1997,
  tracks: 12,
  path: '/y',
};

const lastfmBio = content => async () => ({
  artist: {
    name: 'Radiohead',
    url: 'https://www.last.fm/music/Radiohead',
    mbid: 'a74b1b7f-71a5-4011-9441-d0b5e4122711',
    bio: { content },
  },
});

/** Answers Wikidata and Wikipedia requests from a table, by URL start. */
const stubFetch = answers =>
  mock.method(globalThis, 'fetch', async url => {
    const href = String(url);
    const match = Object.keys(answers).find(start => href.startsWith(start));
    if (!match) return new Response('', { status: 404 });
    return Response.json(answers[match]);
  });

const WIKI = {
  'https://www.wikidata.org/w/api.php': {
    entities: {
      Q44190: {
        sitelinks: {
          enwiki: { title: 'Radiohead' },
          nlwiki: { title: 'Radiohead (band)' },
        },
      },
    },
  },
  'https://en.wikipedia.org/api/rest_v1/page/summary/Radiohead': {
    type: 'standard',
    lang: 'en',
    extract_html: '<p>Radiohead are an English rock band.</p>',
    content_urls: {
      desktop: { page: 'https://en.wikipedia.org/wiki/Radiohead' },
    },
  },
  'https://nl.wikipedia.org/api/rest_v1/page/summary/Radiohead_(band)': {
    type: 'standard',
    lang: 'nl',
    extract_html: '<p>Radiohead is een Britse rockband.</p>',
    content_urls: {
      desktop: { page: 'https://nl.wikipedia.org/wiki/Radiohead_(band)' },
    },
  },
};

const MB_ARTIST = {
  id: 'a74b1b7f-71a5-4011-9441-d0b5e4122711',
  type: 'Group',
  area: { name: 'United Kingdom' },
  'life-span': { begin: '1985', ended: false },
  relations: [
    {
      type: 'wikidata',
      url: { resource: 'https://www.wikidata.org/wiki/Q44190' },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: { name: 'Thom Yorke' },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: { name: 'Jonny Greenwood' },
    },
    {
      type: 'member of band',
      direction: 'forward',
      artist: { name: 'Elsewhere' },
    },
  ],
};

afterEach(() => mock.restoreAll());

describe('biography lookup: Last.fm', () => {
  it('uses Last.fm first, without its read-more link and footer', async () => {
    const host = fakeHost({
      lastfm: lastfmBio(
        'Radiohead are a band.\n\nFrom Abingdon. <a href="https://www.last.fm/music/Radiohead">Read more on Last.fm</a>. User-contributed text is available under the Creative Commons By-SA License; additional terms may apply.',
      ),
    });
    const entry = await createLookup(host).find('artist', radiohead);

    assert.equal(entry.text.source, 'Last.fm');
    assert.equal(entry.text.url, 'https://www.last.fm/music/Radiohead');
    assert.equal(
      entry.text.html,
      '<p>Radiohead are a band.</p><p>From Abingdon.</p>',
    );
    assert.deepEqual(host.calls.lastfm[0], {
      method: 'artist.getinfo',
      params: { artist: 'Radiohead', autocorrect: '1' },
    });
    assert.equal(host.calls.musicbrainz.length, 0);
  });

  it('asks Last.fm in the chosen language', async () => {
    const host = fakeHost({
      settings: { language: 'Deutsch' },
      lastfm: lastfmBio('Radiohead ist eine Band.'),
    });
    const entry = await createLookup(host).find('artist', radiohead);
    assert.equal(host.calls.lastfm[0].params.lang, 'de');
    assert.equal(entry.text.lang, 'de');
  });

  it('tries an album again without its edition suffix', async () => {
    const host = fakeHost({
      lastfm: async (method, { album }) =>
        album === 'OK Computer'
          ? {
              album: {
                url: 'https://www.last.fm/music/Radiohead/OK+Computer',
                wiki: { content: 'The third album.' },
              },
            }
          : { album: { name: album } },
    });
    const entry = await createLookup(host).find('album', {
      ...okComputer,
      name: 'OK Computer (Collector’s Edition)',
    });
    assert.equal(entry.text.html, '<p>The third album.</p>');
    assert.deepEqual(
      host.calls.lastfm.map(call => call.params.album),
      ['OK Computer (Collector’s Edition)', 'OK Computer'],
    );
  });
});

describe('biography lookup: Wikipedia', () => {
  it('falls back to Wikipedia when Last.fm only has its link', async () => {
    stubFetch(WIKI);
    const host = fakeHost({
      lastfm: lastfmBio(
        ' <a href="https://www.last.fm/music/Radiohead">Read more on Last.fm</a>',
      ),
      musicbrainz: async () => MB_ARTIST,
    });
    const entry = await createLookup(host).find('artist', radiohead);

    assert.equal(entry.text.source, 'Wikipedia');
    assert.equal(entry.text.lang, 'en');
    assert.equal(entry.text.url, 'https://en.wikipedia.org/wiki/Radiohead');
    // Last.fm's MusicBrainz id saves the name search
    assert.deepEqual(host.calls.musicbrainz, [
      {
        path: '/artist/a74b1b7f-71a5-4011-9441-d0b5e4122711',
        params: { inc: 'url-rels+artist-rels' },
      },
    ]);
    assert.deepEqual(entry.facts, [
      'Group',
      'United Kingdom',
      'Since 1985',
      'Members: Thom Yorke, Jonny Greenwood',
    ]);
  });

  it('skips Last.fm when the app has no Last.fm key', async () => {
    stubFetch(WIKI);
    const host = fakeHost({
      lastfmAvailable: false,
      musicbrainz: async path =>
        path === '/artist'
          ? { artists: [{ id: MB_ARTIST.id, score: 100 }] }
          : MB_ARTIST,
    });
    const entry = await createLookup(host).find('artist', radiohead);
    assert.equal(entry.text.source, 'Wikipedia');
    assert.equal(host.calls.lastfm.length, 0);
  });

  it('reads the article in the chosen language', async () => {
    stubFetch(WIKI);
    const host = fakeHost({
      settings: { language: 'Nederlands', source: 'Only Wikipedia' },
      musicbrainz: async () => MB_ARTIST,
    });
    const entry = await createLookup(host).find('artist', {
      ...radiohead,
      mbid: MB_ARTIST.id,
    });
    assert.equal(entry.text.lang, 'nl');
    assert.equal(entry.text.html, '<p>Radiohead is een Britse rockband.</p>');
  });

  it('does not use a name match that is not sure', async () => {
    stubFetch(WIKI);
    const host = fakeHost({
      settings: { source: 'Only Wikipedia' },
      musicbrainz: async () => ({ artists: [{ id: 'someone', score: 92 }] }),
    });
    const entry = await createLookup(host).find('artist', radiohead);
    assert.equal(entry.text, null);
    assert.equal(host.calls.musicbrainz.length, 1);
  });

  it('finds an album through its release and release group', async () => {
    stubFetch({
      ...WIKI,
      'https://www.wikidata.org/w/api.php': {
        entities: { Q213: { sitelinks: { enwiki: { title: 'OK_Computer' } } } },
      },
      'https://en.wikipedia.org/api/rest_v1/page/summary/OK_Computer': {
        type: 'standard',
        extract_html: '<p>OK Computer is the third album.</p>',
      },
    });
    const host = fakeHost({
      settings: { source: 'Only Wikipedia' },
      musicbrainz: async path =>
        path.startsWith('/release/')
          ? { 'release-group': { id: 'rg-1' } }
          : {
              'primary-type': 'Album',
              'first-release-date': '1997-05-21',
              relations: [
                {
                  type: 'wikidata',
                  url: { resource: 'https://www.wikidata.org/wiki/Q213' },
                },
              ],
            },
    });
    const entry = await createLookup(host).find('album', {
      ...okComputer,
      mbid: 'release-1',
    });
    assert.equal(entry.text.html, '<p>OK Computer is the third album.</p>');
    assert.deepEqual(entry.facts, ['Album', 'Released May 21, 1997']);
    assert.deepEqual(
      host.calls.musicbrainz.map(call => call.path),
      ['/release/release-1', '/release-group/rg-1'],
    );
  });
});

describe('biography lookup: cache', () => {
  it('asks once for what it found, and for what it did not', async () => {
    const host = fakeHost({ lastfm: lastfmBio('A band.') });
    const lookup = createLookup(host);
    await Promise.all([
      lookup.find('artist', radiohead),
      lookup.find('artist', radiohead),
    ]);
    await lookup.find('artist', radiohead);
    assert.equal(host.calls.lastfm.length, 1);

    const nothing = fakeHost({
      settings: { source: 'Only Last.fm' },
      lastfm: async () => ({ artist: {} }),
    });
    const empty = createLookup(nothing);
    assert.equal((await empty.find('artist', radiohead)).text, null);
    await empty.find('artist', radiohead);
    assert.equal(nothing.calls.lastfm.length, 1);
  });

  it('looks again once a "not found" is a week old', async () => {
    const host = fakeHost({
      settings: { source: 'Only Last.fm' },
      lastfm: async () => ({ artist: {} }),
    });
    const lookup = createLookup(host);
    await lookup.find('artist', radiohead);
    for (const [key, value] of host.stored) {
      host.stored.set(key, { ...value, at: value.at - 8 * 24 * 3600 * 1000 });
    }
    await lookup.find('artist', radiohead);
    assert.equal(host.calls.lastfm.length, 2);
  });

  it('keeps each language and source apart', async () => {
    const settings = {};
    const host = fakeHost({ settings, lastfm: lastfmBio('A band.') });
    const lookup = createLookup(host);
    await lookup.find('artist', radiohead);
    settings.language = 'Svenska';
    await lookup.find('artist', radiohead);
    assert.equal(host.calls.lastfm.length, 2);
  });
});

describe('biography lookup: failures', () => {
  it('does not keep a failure as "not found"', async () => {
    let busy = true;
    stubFetch(WIKI);
    const host = fakeHost({
      settings: { source: 'Only Wikipedia' },
      musicbrainz: async () => {
        if (busy) throw new Error('MusicBrainz request failed with status 503');
        return MB_ARTIST;
      },
    });
    const lookup = createLookup(host);
    const subject = { ...radiohead, mbid: MB_ARTIST.id };
    await assert.rejects(lookup.find('artist', subject), /503/);
    assert.equal(host.stored.size, 0);

    busy = false;
    const entry = await lookup.find('artist', subject);
    assert.equal(entry.text.source, 'Wikipedia');
  });

  it('uses the next source when one fails', async () => {
    stubFetch(WIKI);
    const host = fakeHost({
      lastfm: async () => {
        throw new TypeError('Failed to fetch');
      },
      musicbrainz: async () => MB_ARTIST,
    });
    const entry = await createLookup(host).find('artist', {
      ...radiohead,
      mbid: MB_ARTIST.id,
    });
    assert.equal(entry.text.source, 'Wikipedia');
  });

  it('takes "not found" from Last.fm as an answer', async () => {
    const host = fakeHost({
      settings: { source: 'Only Last.fm' },
      lastfm: async () => {
        throw new Error('Last.fm artist.getinfo failed: Artist not found');
      },
    });
    const entry = await createLookup(host).find('artist', radiohead);
    assert.equal(entry.text, null);
    assert.equal(host.stored.size, 1);
  });
});
