/**
 * The saved plays: one entry per play, with the services it still has to go
 * to, newest first, in plugin storage. Sending, removing and clearing all
 * go through here, one change at a time.
 */

/** Last.fm takes at most 50 scrobbles a call, ListenBrainz 1000 listens. */
export const BATCH = { lastfm: 50, listenbrainz: 1000 };
/** Last.fm ignores scrobbles older than this. */
export const LASTFM_MAX_AGE = 14 * 24 * 60 * 60;
export const SERVICES = ['lastfm', 'listenbrainz'];
export const NAMES = { lastfm: 'Last.fm', listenbrainz: 'ListenBrainz' };

const ENTRIES = 'entries';
const IMPORTED = 'imported-scrobble-cache';

const slug = text =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

export function createStore(host, { now = () => Date.now() } = {}) {
  let entries = [];
  const events = new EventTarget();
  let queue = Promise.resolve();

  const seconds = () => Math.floor(now() / 1000);
  const changed = () => events.dispatchEvent(new Event('change'));

  /** Runs changes one after the other, so none overwrites another. */
  const serial = work => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
  const save = async next => {
    entries = next;
    await host.storage.set(ENTRIES, entries);
    changed();
  };

  const isOld = entry => seconds() - entry.scrobbledAt > LASTFM_MAX_AGE;
  const pendingFor = service =>
    entries.filter(entry => entry.pending.includes(service));

  /** Takes `service` off the given entries; entries left with none go. */
  const without = (ids, service) =>
    entries
      .map(entry =>
        ids.has(entry.id)
          ? {
              ...entry,
              pending: entry.pending.filter(item => item !== service),
            }
          : entry,
      )
      .filter(entry => entry.pending.length);

  const store = {
    on: (type, listener, options) =>
      events.addEventListener(type, listener, options),

    async load() {
      const kept = await host.storage.get(ENTRIES);
      entries = Array.isArray(kept) ? kept : [];
      changed();
    },

    /** The entries, newest first. */
    entries: () => entries.map(entry => ({ ...entry })),

    /** How many entries wait for each service. */
    counts: () =>
      Object.fromEntries(
        SERVICES.map(service => [service, pendingFor(service).length]),
      ),

    /** How many entries for Last.fm are too old for it to take. */
    oldForLastfm: () => pendingFor('lastfm').filter(isOld).length,

    /** Keeps a play that was held back from `services`. */
    add: ({ track, scrobbledAt }, services) =>
      serial(async () => {
        const pending = SERVICES.filter(service => services.includes(service));
        if (!pending.length) return;
        const entry = {
          id: `${scrobbledAt}-${slug(track.title)}-${Math.random().toString(36).slice(2, 6)}`,
          artist: track.artist,
          album: track.album || undefined,
          track: track.title,
          duration: track.duration || undefined,
          scrobbledAt,
          pending,
        };
        await save([entry, ...entries]);
      }),

    /**
     * Sends what waits for `service`, oldest first, in batches. Each batch
     * is taken off once the service accepts it; a batch that fails stops
     * the sending and stays. Last.fm skips what it would ignore as too old.
     * Resolves with what happened.
     */
    send: service =>
      serial(async () => {
        const result = { sent: 0, ignored: 0, skipped: 0, error: undefined };
        let waiting = pendingFor(service).reverse();
        if (service === 'lastfm') {
          result.skipped = waiting.filter(isOld).length;
          waiting = waiting.filter(entry => !isOld(entry));
        }
        for (let i = 0; i < waiting.length; i += BATCH[service]) {
          const batch = waiting.slice(i, i + BATCH[service]);
          try {
            if (service === 'lastfm') {
              const { accepted, ignored } = await host.lastfm.scrobble(
                batch.map(entry => ({
                  artist: entry.artist,
                  track: entry.track,
                  album: entry.album,
                  timestamp: entry.scrobbledAt,
                  duration: entry.duration,
                })),
              );
              result.sent += accepted;
              result.ignored += ignored;
            } else {
              await host.listenbrainz.submit(
                batch.map(entry => ({
                  artist: entry.artist,
                  track: entry.track,
                  album: entry.album,
                  listenedAt: entry.scrobbledAt,
                  durationMs: entry.duration
                    ? Math.round(entry.duration * 1000)
                    : undefined,
                })),
              );
              result.sent += batch.length;
            }
          } catch (error) {
            result.error = error;
            break;
          }
          // what the service accepted or ignored will not be sent again
          await save(without(new Set(batch.map(entry => entry.id)), service));
        }
        return result;
      }),

    /** Drops what Last.fm would ignore as too old, for Last.fm only. */
    dropOldForLastfm: () =>
      serial(() =>
        save(
          without(
            new Set(
              pendingFor('lastfm')
                .filter(isOld)
                .map(({ id }) => id),
            ),
            'lastfm',
          ),
        ),
      ),

    /** Removes one entry, for every service. */
    remove: id => serial(() => save(entries.filter(entry => entry.id !== id))),

    /** Clears one service's list, or everything. */
    clear: service =>
      serial(() =>
        save(
          service ? without(new Set(entries.map(({ id }) => id)), service) : [],
        ),
      ),

    /**
     * Takes over the list the app kept until 4.5.1, once: those were only
     * ever meant for Last.fm. Resolves with how many were taken over.
     */
    importLegacy: () =>
      serial(async () => {
        if (await host.storage.get(IMPORTED)) return 0;
        const old = await host.lastfm.takeLegacyScrobbles();
        const imported = old.map(scrobble => ({
          id: `${scrobble.timestamp}-${slug(scrobble.track)}-legacy`,
          artist: scrobble.artist,
          album: scrobble.album || undefined,
          track: scrobble.track,
          scrobbledAt: scrobble.timestamp,
          pending: ['lastfm'],
        }));
        if (imported.length) {
          await save(
            [...entries, ...imported].sort(
              (a, b) => b.scrobbledAt - a.scrobbledAt,
            ),
          );
        }
        await host.storage.set(IMPORTED, true);
        return imported.length;
      }),
  };
  return store;
}
