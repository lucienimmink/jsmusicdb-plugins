/** How many tracks to keep; the least recently shown go first. */
export const MOST = 500;
/** How long "not found" counts. */
const NOT_FOUND = 7 * 24 * 60 * 60 * 1000;
const ORDER = 'order';

/**
 * A track's key: by name and length, not by id, so a dropped file and the
 * same track in the collection share their lyrics.
 */
const keyOf = ({ artist, title, album, duration }) =>
  `lyrics:${JSON.stringify([artist, title, album, Math.round(duration)])}`;

/** The lyrics kept on this device, on the plugin's storage. */
export function createCache(storage) {
  /** Changes of the order, one after another. */
  let queue = Promise.resolve();
  const touch = key =>
    (queue = queue
      .then(async () => {
        const order = (await storage.get(ORDER)) ?? [];
        const next = [...order.filter(other => other !== key), key];
        const gone = next.splice(0, Math.max(0, next.length - MOST));
        await Promise.all(gone.map(old => storage.delete(old)));
        await storage.set(ORDER, next);
      })
      .catch(error => console.warn('Lyrics: unable to tidy up', error)));

  return {
    /** `{ lyrics }`, undefined lyrics for "not found"; or undefined. */
    async read(track, now = Date.now()) {
      const key = keyOf(track);
      const kept = await storage.get(key).catch(() => undefined);
      if (!kept) return undefined;
      if (!kept.lyrics && now - kept.at > NOT_FOUND) return undefined;
      void touch(key);
      return { lyrics: kept.lyrics };
    },
    /** Lyrics that cannot be kept are only asked for again. */
    async write(track, lyrics, now = Date.now()) {
      const key = keyOf(track);
      try {
        await storage.set(key, { at: now, lyrics });
        await touch(key);
      } catch (error) {
        console.warn('Lyrics: unable to keep them', error);
      }
    },
  };
}
