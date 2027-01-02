/**
 * The listens to show: which service they are from, those it gave last time
 * at once, then the new ones, with what this device played in between. It asks
 * the service only while something watches, the page is visible and the list
 * can have changed.
 */
import { merge, stillPending } from './listens.js';

/** Always this many are read, so showing more of them asks nothing. */
const READ = 10;
/** For listens from other devices. */
const POLL = 60_000;
/** After a listen from here, so the service has it. */
const AFTER_LISTEN = 10_000;
/** A page that shows again reads only what is older than this. */
const STALE = 30_000;
/** How long the chosen service has to start, before another takes its place. */
const WAIT = 5_000;

/** The services that come first, until another is chosen. */
const FIRST = ['lastfm', 'listenbrainz'];

export function createFeed(
  host,
  { poll = POLL, afterListen = AFTER_LISTEN, stale = STALE, wait = WAIT } = {},
) {
  const events = new EventTarget();
  const changed = () => events.dispatchEvent(new Event('change'));

  /** What was chosen, and what the services gave last: { user, listens }. */
  let chosen;
  let kept = {};
  let pending = [];
  /** The service that shows, and whether its listens are in. */
  let service;
  let request = 0;
  let readAt = 0;
  /** The service that is asked now, and the one that did not answer. */
  let asking;
  let failed;
  let timer;
  let waiting;
  let watchers = 0;

  const limits = id => host.scrobbling.limits(id);
  const tells = id => !!limits(id)?.recent;
  /** The linked ones, without those that run and do not tell. */
  const linked = () => {
    const linked = host.accounts.linked.filter(id => !limits(id) || tells(id));
    return [
      ...FIRST.filter(id => linked.includes(id)),
      ...linked.filter(id => !FIRST.includes(id)),
    ];
  };
  const sources = () => linked().filter(tells);

  const ready = Promise.all([
    host.storage.get('service'),
    host.storage.get('listens'),
  ]).then(
    ([id, listens]) => {
      chosen ??= id;
      kept = { ...listens, ...kept };
    },
    error => console.warn('Recently listened: nothing kept to read', error),
  );

  const unschedule = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const schedule = delay => {
    unschedule();
    if (!watchers || !service || document.visibilityState === 'hidden') return;
    timer = setTimeout(() => void read(), delay);
  };

  const read = async () => {
    unschedule();
    const id = service;
    if (!id || !tells(id)) return;
    const current = ++request;
    asking = id;
    try {
      const user = await host.accounts.user(id);
      const listens = await host.scrobbling.recent(id, READ);
      if (current !== request) return;
      failed = undefined;
      kept = { ...kept, [id]: { user, listens } };
      pending = stillPending(listens, pending);
      await host.storage.set('listens', kept);
    } catch (error) {
      if (current !== request) return;
      console.error('Unable to load recently played tracks:', error);
      failed = id;
    }
    if (current !== request) return;
    asking = undefined;
    readAt = Date.now();
    changed();
    // unless something was listened to meanwhile: that is sooner
    if (!timer) schedule(poll);
  };

  /** Forgets what is of accounts that are no longer linked, or of others. */
  const clean = async () => {
    const users = await Promise.all(
      Object.keys(kept).map(async id => [
        id,
        host.accounts.linked.includes(id) && (await host.accounts.user(id)),
      ]),
    );
    const gone = users.filter(([id, user]) => kept[id]?.user !== user);
    if (!gone.length) return;
    for (const [id] of gone) delete kept[id];
    await host.storage.set('listens', kept);
  };

  /** Picks the service to show, and reads it when that is another one. */
  const pick = ({ late = false } = {}) => {
    clearTimeout(waiting);
    if (!watchers) return;
    const all = linked();
    const preferred = all.includes(chosen) ? chosen : all[0];
    // those that start later than the others show what they gave last
    const starting = preferred && !tells(preferred) && !late;
    const next = starting
      ? preferred
      : tells(preferred)
        ? preferred
        : sources()[0];
    if (starting) waiting = setTimeout(() => pick({ late: true }), wait);
    const other = next !== service;
    service = next;
    if (other) {
      request++;
      asking = undefined;
      failed = undefined;
    }
    changed();
    if (service && tells(service) && (other || !readAt) && !asking) {
      void read();
    }
  };

  const { signal } = host;
  host.player.on('scrobble', ({ track, loved, listenedAt }) => {
    const { artist, title, album, mbid } = track;
    pending = [
      ...stillPending([], pending),
      { artist, title, album, mbid, loved, listenedAt },
    ];
    changed();
    schedule(afterListen);
  });
  host.scrobbling.on('change', () => {
    // one that started now gives what it has
    if (service && !tells(service)) readAt = 0;
    pick();
  });
  host.on('account-change', async () => {
    await ready;
    await clean().catch(error => console.warn('Recently listened:', error));
    request++;
    asking = undefined;
    readAt = 0;
    pick();
  });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.visibilityState === 'hidden') unschedule();
      else if (Date.now() - readAt >= stale) schedule(0);
      else schedule(poll);
    },
    { signal },
  );
  signal.addEventListener('abort', () => {
    unschedule();
    clearTimeout(waiting);
  });

  return {
    /** Keeps the list up to date, and tells of changes, until it aborts. */
    async watch(listener, signal) {
      events.addEventListener('change', listener, { signal });
      watchers++;
      signal.addEventListener('abort', () => {
        watchers--;
        if (watchers) return;
        unschedule();
        clearTimeout(waiting);
      });
      await ready;
      if (signal.aborted) return;
      await clean().catch(error => console.warn('Recently listened:', error));
      readAt = 0;
      pick();
    },
    /** The services to choose from: { id, name }. */
    sources: () =>
      linked()
        .filter(id => tells(id) || id === service)
        .map(id => ({ id, name: host.accounts.name(id) })),
    get service() {
      return service;
    },
    async choose(id) {
      chosen = id;
      pick();
      await host.storage.set('service', id);
    },
    /** Whether it has nothing to show, as the service does not answer. */
    get failed() {
      return !!service && failed === service && !kept[service];
    },
    /** The listens, newest first; undefined while there are none yet. */
    get listens() {
      const listens = service && kept[service]?.listens;
      return listens && merge(listens, stillPending(listens, pending));
    },
  };
}
