/** Every period includes today, so an answer is good for an hour. */
export const TTL = 60 * 60 * 1000;

export const isFresh = (cached, now = Date.now()) =>
  now - cached.fetchedAt < TTL;

/** The answers kept on this device: one per view, source and period. */
export function createCache(storage) {
  const key = (view, { kind, user }, period) =>
    `${view}:${kind}:${user}:${period}`;
  return {
    /** `{ fetchedAt, value }`, or undefined, also when it cannot be read. */
    async read(view, source, period) {
      const cached = await storage
        .get(key(view, source, period))
        .catch(() => undefined);
      return cached?.value && typeof cached.fetchedAt === 'number'
        ? cached
        : undefined;
    },
    /** Keeps an answer; one that cannot be kept is only asked for again. */
    write: (view, source, period, value, now = Date.now()) =>
      storage
        .set(key(view, source, period), { fetchedAt: now, value })
        .catch(() => {}),
  };
}
