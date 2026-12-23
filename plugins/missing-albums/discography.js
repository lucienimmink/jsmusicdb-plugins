/**
 * Reads what an artist released from MusicBrainz, which allows one call a
 * second, and keeps it in plugin storage: a discography for a week, the
 * release group of a release for good.
 */
import { normalise } from './compare.js';

const KEEP_FOR = 7 * 24 * 60 * 60 * 1000;
const PAGE = 100;
/** Enough for nearly everyone; a composer can have thousands. */
const MOST_PAGES = 10;

const lucene = text => `"${String(text).replace(/["\\]/g, '\\$&')}"`;

const toGroup = group => ({
  id: group.id,
  title: group.title,
  type: group['primary-type'] ?? '',
  secondary: group['secondary-types'] ?? [],
  date: group['first-release-date'] ?? '',
  credit: (group['artist-credit'] ?? [])
    .map(({ name, joinphrase = '' }) => name + joinphrase)
    .join(''),
  artists: (group['artist-credit'] ?? []).map(({ name }) => name),
});

export function createDiscography(host) {
  /**
   * The artist's id: from the tags, or else by name, when MusicBrainz knows
   * exactly one artist with that name.
   */
  const artistId = async ({ name, mbid }) => {
    if (mbid) return mbid;
    const { artists = [] } = await host.musicbrainz.get('/artist', {
      query: `artist:${lucene(name)}`,
      limit: '25',
    });
    const wanted = normalise(name);
    const same = artists.filter(artist => normalise(artist.name) === wanted);
    return same.length === 1 ? same[0].id : undefined;
  };

  return {
    /**
     * The artist's release groups, as `{ groups, complete }`; undefined when
     * it is not certain who the artist is.
     */
    async read(artist, signal) {
      const id = await artistId(artist);
      if (!id) return undefined;
      const key = `artist:${id}`;
      const kept = await host.storage.get(key);
      if (kept && Date.now() - kept.at < KEEP_FOR) return kept;

      const groups = new Map();
      let total = Infinity;
      let page = 0;
      while (page * PAGE < total && page < MOST_PAGES) {
        signal.throwIfAborted();
        const answer = await host.musicbrainz.get('/release-group', {
          artist: id,
          inc: 'artist-credits',
          // as on the website: without what only has bootlegs
          'release-group-status': 'website-default',
          limit: String(PAGE),
          offset: String(page * PAGE),
        });
        total = answer['release-group-count'] ?? 0;
        for (const group of answer['release-groups'] ?? []) {
          groups.set(group.id, toGroup(group));
        }
        page += 1;
      }
      const found = {
        at: Date.now(),
        groups: [...groups.values()],
        complete: page * PAGE >= total,
      };
      await host.storage.set(key, found);
      return found;
    },

    /** The release groups of these albums, as far as asked before. */
    async knownReleases(albums) {
      const known = new Map();
      for (const { mbid } of albums) {
        if (!mbid) continue;
        const group = await host.storage.get(`release:${mbid}`);
        if (group !== undefined) known.set(mbid, group);
      }
      return known;
    },

    /** The release group of a release; null when MusicBrainz has none. */
    async releaseGroup(mbid) {
      let group = null;
      try {
        const release = await host.musicbrainz.get(`/release/${mbid}`, {
          inc: 'release-groups',
        });
        group = release['release-group']?.id ?? null;
      } catch (error) {
        // an id it does not know, or that is none, is an answer too
        if (!/: 40[04]$/.test(String(error?.message))) throw error;
      }
      await host.storage.set(`release:${mbid}`, group);
      return group;
    },
  };
}
