import { findInCollection } from './art.js';
import { createCache, isFresh } from './cache.js';
import { createLastfm } from './lastfm.js';
import { createListenbrainz } from './listenbrainz.js';
import { kindOf } from './model.js';
import { linkedSources, pickSource } from './sources.js';

/**
 * Everything the page and the panel show, from one place. The views are
 * `overview`, `timeline` and `clock`; each is fetched and kept on its own.
 */
export function createData(host) {
  const cache = createCache(host.storage);
  const services = {
    lastfm: createLastfm(host),
    listenbrainz: createListenbrainz(host),
  };
  const preferred = () => kindOf(host.settings.get('source'));

  const data = {
    cache,
    sources: () => linkedSources(host),
    pick: sources => pickSource(sources, preferred()),
    /** What is in the collection; only Last.fm gives artists other names. */
    find: (history, source) =>
      findInCollection(
        host,
        history,
        source?.kind === 'lastfm' && host.settings.get('ownNames') !== false,
      ),
    /** Forgets what is shared in memory, for Try again. */
    forget: () => services.listenbrainz.clear(),

    /** A new answer, which is kept. */
    async fetch(view, source, period) {
      const value = await services[source.kind][view](source.user, period);
      await cache.write(view, source, period, value);
      return value;
    },

    /** This week's overview; undefined without a linked account. */
    async week() {
      const source = data.pick(await data.sources());
      if (!source) return undefined;
      const cached = await cache.read('overview', source, 'week');
      if (cached && isFresh(cached)) return cached.value;
      try {
        return await data.fetch('overview', source, 'week');
      } catch (error) {
        if (cached) return cached.value;
        throw error;
      }
    },
  };
  return data;
}
