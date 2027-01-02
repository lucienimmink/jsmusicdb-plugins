/**
 * The saved plays: one entry per play, with the services it still has to go
 * to, newest first, in plugin storage. Sending, removing and clearing all
 * go through here, one change at a time.
 */

/**
 * The services to hold back from: those with a switch in plugin.json. Not
 * Pleroma, which gives a play the time it is sent.
 */
export const NAMES = {
  lastfm: 'Last.fm',
  listenbrainz: 'ListenBrainz',
  librefm: 'Libre.fm',
  tealfm: 'teal.fm',
};
export const SERVICES = Object.keys(NAMES);

/**
 * What a service takes: how many plays a call, and how old, in seconds. The
 * app says so since 5.16 (host.scrobbling.limits), while its plugin runs.
 */
const LIMITS = {
  lastfm: { batch: 50, maxAge: 14 * 24 * 60 * 60 },
  listenbrainz: { batch: 1000 },
};

/** Whether an account is linked; before 5.16 the app knew only two. */
export const isLinked = (host, service) =>
  host.accounts.linked?.includes(service) ?? !!host.accounts[service];

/** What services can use of a track besides its names, kept with a play. */
const DETAILS = [
  'artists',
  'albumArtist',
  'mbid',
  'trackMbid',
  'recordingMbid',
  'artistMbids',
];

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

  const limits = service =>
    host.scrobbling.limits?.(service) ?? LIMITS[service] ?? { batch: 1 };
  const isOldFor = service => {
    const { maxAge = Infinity } = limits(service);
    return entry => seconds() - entry.scrobbledAt > maxAge;
  };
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

  /** Sends a batch through the app, which passes it to the service. */
  const sendBatch = async (service, batch) => {
    if (host.scrobbling.send) {
      return host.scrobbling.send(
        service,
        batch.map(
          ({ artist, track, album, duration, details, scrobbledAt }) => ({
            track: {
              artists: [artist],
              albumArtist: '',
              ...details,
              artist,
              title: track,
              album: album ?? '',
              duration: duration ?? 0,
            },
            scrobbledAt,
          }),
        ),
      );
    }
    if (service === 'lastfm') {
      return host.lastfm.scrobble(
        batch.map(entry => ({
          artist: entry.artist,
          track: entry.track,
          album: entry.album,
          timestamp: entry.scrobbledAt,
          duration: entry.duration,
        })),
      );
    }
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
    return { accepted: batch.length, ignored: 0 };
  };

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

    /** How many entries for a service are too old for it to take. */
    oldFor: service => pendingFor(service).filter(isOldFor(service)).length,

    /** How old a service takes them, in seconds. */
    maxAge: service => limits(service).maxAge,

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
          details: Object.fromEntries(
            DETAILS.filter(key => track[key] !== undefined).map(key => [
              key,
              track[key],
            ]),
          ),
          pending,
        };
        await save([entry, ...entries]);
      }),

    /**
     * Sends what waits for `service`, oldest first, in batches. Each batch
     * is taken off once the service accepts it; a batch that fails stops
     * the sending and stays. What is too old for the service is skipped.
     * Resolves with what happened.
     */
    send: service =>
      serial(async () => {
        const result = { sent: 0, ignored: 0, skipped: 0, error: undefined };
        const isOld = isOldFor(service);
        const { batch: size } = limits(service);
        const all = pendingFor(service).reverse();
        const waiting = all.filter(entry => !isOld(entry));
        result.skipped = all.length - waiting.length;
        for (let i = 0; i < waiting.length; i += size) {
          const batch = waiting.slice(i, i + size);
          try {
            const { accepted, ignored } = await sendBatch(service, batch);
            result.sent += accepted;
            result.ignored += ignored;
          } catch (error) {
            result.error = error;
            break;
          }
          // what the service accepted or ignored will not be sent again
          await save(without(new Set(batch.map(entry => entry.id)), service));
        }
        return result;
      }),

    /** Drops what is too old for a service, for that service only. */
    dropOldFor: service =>
      serial(() =>
        save(
          without(
            new Set(
              pendingFor(service)
                .filter(isOldFor(service))
                .map(({ id }) => id),
            ),
            service,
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
