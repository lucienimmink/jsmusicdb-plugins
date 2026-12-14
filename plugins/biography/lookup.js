/**
 * Finds the story of an artist or an album, and facts about it.
 *
 * Text comes from Last.fm (through host.lastfm, with the app's key) or
 * Wikipedia (found through MusicBrainz and Wikidata), in the order the
 * `source` setting asks. Facts come from MusicBrainz. Everything found is
 * kept in plugin storage: text for 30 days, "nothing found" for a week.
 */

const DAY = 24 * 60 * 60 * 1000;
const FOUND_FOR = 30 * DAY;
const NOT_FOUND_FOR = 7 * DAY;

/** The `language` setting's options, as language codes. */
const LANGUAGES = {
  English: 'en',
  Deutsch: 'de',
  Español: 'es',
  Français: 'fr',
  Italiano: 'it',
  日本語: 'ja',
  Nederlands: 'nl',
  Polski: 'pl',
  Português: 'pt',
  Русский: 'ru',
  Svenska: 'sv',
};

/** The `source` setting's options, as the sources to try in order. */
const SOURCES = {
  'Last.fm first': ['lastfm', 'wikipedia'],
  'Wikipedia first': ['wikipedia', 'lastfm'],
  'Only Last.fm': ['lastfm'],
  'Only Wikipedia': ['wikipedia'],
};

/** Edition suffixes, tried without when the full album name finds nothing. */
const EDITION =
  /\s*[([][^)\]]*\b(edition|remaster(ed)?|deluxe|expanded|anniversary|bonus|version|mono|stereo|reissue)\b[^)\]]*[)\]]\s*$/i;

const LASTFM_FOOTER =
  /User-contributed text is available under the Creative Commons By-SA License; additional terms may apply\.?/gi;
const LASTFM_READ_MORE = /<a [^>]*>\s*Read more on Last\.fm\s*<\/a>\.?/gi;

const lucene = text => `"${String(text).replace(/["\\]/g, '\\$&')}"`;
const year = date => (date ? String(date).slice(0, 4) : '');

/** Whether HTML has any text once its tags are gone. */
const hasText = html => html.replace(/<[^>]*>/g, '').trim().length > 0;

export function createLookup(host) {
  const pending = new Map();

  const language = () => {
    const choice = host.settings.get('language');
    return LANGUAGES[choice] ?? host.language ?? 'en';
  };
  const sources = () => {
    const order =
      SOURCES[host.settings.get('source')] ?? SOURCES['Last.fm first'];
    // without the app's Last.fm key, Last.fm is skipped
    return order.filter(source => source !== 'lastfm' || host.lastfm.available);
  };

  const subjectKey = (kind, subject) =>
    kind === 'artist'
      ? `artist|${subject.mbid || subject.name.toLowerCase()}`
      : `album|${subject.mbid || `${subject.artist}|${subject.name}`.toLowerCase()}`;

  // --- Last.fm ---------------------------------------------------------------

  const fromLastfmHtml = content => {
    const cleaned = String(content ?? '')
      .replace(LASTFM_READ_MORE, '')
      .replace(LASTFM_FOOTER, '')
      .trim();
    if (!hasText(cleaned)) return '';
    const paragraphs = cleaned
      .split(/\n\s*\n/)
      .map(paragraph => paragraph.trim())
      .filter(Boolean)
      .map(paragraph => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
      .join('');
    return host.sanitize(paragraphs);
  };

  const lastfm = async (kind, subject, lang) => {
    const params = {
      artist: kind === 'artist' ? subject.name : subject.artist,
    };
    if (lang !== 'en') params.lang = lang;
    const ask = async album => {
      try {
        const answer = await host.lastfm.get(`${kind}.getinfo`, {
          ...params,
          ...(album ? { album } : {}),
          autocorrect: '1',
        });
        return answer[kind];
      } catch (error) {
        // an answer from Last.fm, such as "not found", is not a failure
        if (String(error?.message).startsWith('Last.fm ')) return undefined;
        throw error;
      }
    };
    let found = await ask(kind === 'album' ? subject.name : undefined);
    if (kind === 'album' && !found?.wiki && EDITION.test(subject.name)) {
      found = await ask(subject.name.replace(EDITION, ''));
    }
    const text = kind === 'artist' ? found?.bio : found?.wiki;
    const html = fromLastfmHtml(text?.content || text?.summary);
    if (!html) return { mbid: found?.mbid || undefined };
    return {
      mbid: found?.mbid || undefined,
      text: {
        html,
        lang,
        source: 'Last.fm',
        url: found.url,
      },
    };
  };

  // --- MusicBrainz ---------------------------------------------------------

  /** The MusicBrainz artist, with its links and members. */
  const musicbrainzArtist = async (subject, lastfmMbid) => {
    let mbid = subject.mbid || lastfmMbid;
    if (!mbid) {
      const { artists = [] } = await host.musicbrainz.get('/artist', {
        query: `artist:${lucene(subject.name)}`,
        limit: '1',
      });
      // only a sure match: not the story of someone else with that name
      if (artists[0]?.score !== 100) return undefined;
      mbid = artists[0].id;
    }
    return host.musicbrainz.get(`/artist/${mbid}`, {
      inc: 'url-rels+artist-rels',
    });
  };

  /** The MusicBrainz release group of an album, with its links. */
  const musicbrainzAlbum = async subject => {
    let group;
    if (subject.mbid) {
      try {
        const release = await host.musicbrainz.get(`/release/${subject.mbid}`, {
          inc: 'release-groups',
        });
        group = release['release-group']?.id;
      } catch {
        // the tags may hold a release group id instead
        group = subject.mbid;
      }
    }
    if (!group) {
      const search = async name => {
        const { 'release-groups': groups = [] } = await host.musicbrainz.get(
          '/release-group',
          {
            query: `releasegroup:${lucene(name)} AND artist:${lucene(subject.artist)}`,
            limit: '1',
          },
        );
        return groups[0]?.score === 100 ? groups[0].id : undefined;
      };
      group = await search(subject.name);
      if (!group && EDITION.test(subject.name)) {
        group = await search(subject.name.replace(EDITION, ''));
      }
    }
    if (!group) return undefined;
    return host.musicbrainz.get(`/release-group/${group}`, { inc: 'url-rels' });
  };

  const artistFacts = artist => {
    const facts = [];
    if (artist.type) facts.push(artist.type);
    if (artist.area?.name) facts.push(artist.area.name);
    const span = artist['life-span'] ?? {};
    const begin = year(span.begin);
    const end = year(span.end);
    const person = artist.type === 'Person';
    if (begin && end) facts.push(`${begin}–${end}`);
    else if (begin) facts.push(person ? `Born ${begin}` : `Since ${begin}`);
    if (artist.type === 'Group') {
      const members = [
        ...new Set(
          (artist.relations ?? [])
            .filter(
              relation =>
                relation.type === 'member of band' &&
                relation.direction === 'backward' &&
                relation.artist?.name,
            )
            .map(relation => relation.artist.name),
        ),
      ];
      if (members.length) facts.push(`Members: ${members.join(', ')}`);
    }
    return facts;
  };

  const albumFacts = group => {
    const facts = [];
    if (group['primary-type']) facts.push(group['primary-type']);
    const date = group['first-release-date'];
    if (/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) {
      const released = new Intl.DateTimeFormat(host.language, {
        dateStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${date}T00:00:00Z`));
      facts.push(`Released ${released}`);
    } else if (date) {
      facts.push(`Released ${year(date)}`);
    }
    return facts;
  };

  /**
   * Facts and Wikipedia links from MusicBrainz, or undefined when it does
   * not know the artist or album. Throws when it could not be asked.
   */
  const musicbrainz = async (kind, subject, lastfmMbid) => {
    try {
      const found =
        kind === 'artist'
          ? await musicbrainzArtist(subject, lastfmMbid)
          : await musicbrainzAlbum(subject);
      if (!found) return undefined;
      const urls = (found.relations ?? [])
        .filter(relation => relation.url?.resource)
        .map(relation => ({ type: relation.type, url: relation.url.resource }));
      return {
        facts: kind === 'artist' ? artistFacts(found) : albumFacts(found),
        wikidata: urls
          .find(({ type }) => type === 'wikidata')
          ?.url.match(/Q\d+$/)?.[0],
        wikipedia: urls.find(({ type }) => type === 'wikipedia')?.url,
      };
    } catch (error) {
      // an id it does not know is an answer too
      if (/: 404$/.test(String(error?.message))) return undefined;
      throw error;
    }
  };

  // --- Wikipedia ---------------------------------------------------------------

  /** The Wikipedia article's language and title, from Wikidata's sitelinks. */
  const article = async (info, lang) => {
    if (info?.wikidata) {
      const url = new URL('https://www.wikidata.org/w/api.php');
      url.search = new URLSearchParams({
        action: 'wbgetentities',
        ids: info.wikidata,
        props: 'sitelinks',
        format: 'json',
        origin: '*',
      });
      const response = await fetch(url, { signal: host.signal });
      if (response.status >= 500)
        throw new Error(`Wikidata: ${response.status}`);
      if (response.ok) {
        const { entities = {} } = await response.json();
        const links = entities[info.wikidata]?.sitelinks ?? {};
        for (const code of [lang, 'en']) {
          const title = links[`${code}wiki`]?.title;
          if (title) return { lang: code, title };
        }
      }
    }
    // an old-style link straight to an article
    const match = info?.wikipedia?.match(
      /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/(.+)$/,
    );
    if (match) return { lang: match[1], title: decodeURIComponent(match[2]) };
    return undefined;
  };

  /** The Wikipedia text, or undefined; throws when it could not be asked. */
  const wikipedia = async (info, lang) => {
    const found = await article(info, lang);
    if (!found) return undefined;
    const title = encodeURIComponent(found.title.replaceAll(' ', '_'));
    const response = await fetch(
      `https://${found.lang}.wikipedia.org/api/rest_v1/page/summary/${title}`,
      { signal: host.signal },
    );
    if (response.status >= 500)
      throw new Error(`Wikipedia: ${response.status}`);
    if (!response.ok) return undefined;
    const summary = await response.json();
    if (summary.type === 'disambiguation') return undefined;
    const html = host.sanitize(summary.extract_html || '');
    if (!hasText(html)) return undefined;
    return {
      html,
      lang: summary.lang || found.lang,
      source: 'Wikipedia',
      url: summary.content_urls?.desktop?.page,
    };
  };

  // --- finding and keeping ---------------------------------------------------------

  /**
   * Tries the sources in order. Nothing found is an answer, kept for a
   * week; a source that could not be asked is not: then it throws, so the
   * next look asks again.
   */
  const fetchEntry = async (kind, subject) => {
    const lang = language();
    let info; // MusicBrainz, asked at most once
    let lastfmMbid;
    let failed;
    for (const source of sources()) {
      try {
        if (source === 'lastfm') {
          const found = await lastfm(kind, subject, lang);
          lastfmMbid = found.mbid;
          if (found.text) return { text: found.text };
        } else {
          info ??= await musicbrainz(kind, subject, lastfmMbid);
          const text = await wikipedia(info, lang);
          if (text) return { text, facts: info?.facts };
        }
      } catch (error) {
        failed = error;
      }
    }
    if (failed) throw failed;
    return { text: null, facts: info?.facts };
  };

  const storageKey = (kind, subject) =>
    `${subjectKey(kind, subject)}|${language()}|${host.settings.get('source')}`;

  const fresh = entry =>
    entry && Date.now() - entry.at < (entry.text ? FOUND_FOR : NOT_FOUND_FOR);

  /**
   * The story of an artist or album: from storage when it is fresh,
   * otherwise looked up (once, however often it is asked for meanwhile).
   * `refresh` looks it up again regardless. Offline, an old entry is better
   * than none.
   */
  const find = (kind, subject, { refresh = false } = {}) => {
    const key = storageKey(kind, subject);
    if (pending.has(key)) return pending.get(key);
    const lookup = (async () => {
      const kept = await host.storage.get(key);
      if (!refresh && fresh(kept)) return kept;
      if (globalThis.navigator?.onLine === false && kept) return kept;
      try {
        const entry = { ...(await fetchEntry(kind, subject)), at: Date.now() };
        await host.storage.set(key, entry);
        return entry;
      } catch (error) {
        if (kept) return kept;
        throw error;
      }
    })().finally(() => pending.delete(key));
    pending.set(key, lookup);
    return lookup;
  };

  /** The facts, from MusicBrainz, for an entry that has none yet. */
  const facts = async (kind, subject) => {
    const key = storageKey(kind, subject);
    const kept = await host.storage.get(key);
    if (kept?.facts) return kept.facts;
    const info = await musicbrainz(kind, subject);
    const found = info?.facts ?? [];
    if (kept) await host.storage.set(key, { ...kept, facts: found });
    return found;
  };

  return { find, facts };
}
