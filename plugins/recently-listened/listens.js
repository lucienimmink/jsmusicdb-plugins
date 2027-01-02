/** What a list of listens is made of: no host, no DOM. */

/** A listen from this device shows this long while the service catches up. */
export const PENDING_TTL = 10 * 60;
/** Listens this close together (in seconds) are taken to be the same one. */
const SAME_LISTEN_WINDOW = 5 * 60;

const normalise = (value = '') => value.trim().toLowerCase();

export const isSameListen = (a, b) =>
  normalise(a.artist) === normalise(b.artist) &&
  normalise(a.title) === normalise(b.title) &&
  Math.abs(a.listenedAt - b.listenedAt) <= SAME_LISTEN_WINDOW;

/** Whether a listen is of the track as it plays now. */
export const isListenOf = (track, listen, now = Date.now() / 1000) =>
  normalise(track.artist) === normalise(listen.artist) &&
  normalise(track.title) === normalise(listen.title) &&
  now - listen.listenedAt < (track.duration || 600) + 60;

/** The listens of this device the service does not show yet. */
export const stillPending = (listens, pending, now = Date.now() / 1000) =>
  pending.filter(
    own =>
      now - own.listenedAt < PENDING_TTL &&
      !listens.some(listen => isSameListen(own, listen)),
  );

/** Both, newest first. */
export const merge = (listens, pending) =>
  [...pending, ...listens].sort((a, b) => b.listenedAt - a.listenedAt);

/** How long a row that left is kept: longer than any skin takes to close it. */
const KEEP = 1000;

/**
 * Gives every row an id, so that a change opens or closes only the rows it is
 * about; the others stay the elements they were. What was playing keeps its
 * row once it is a listen. CSS does the moving, so a row that left stays for a
 * moment, marked as leaving.
 *
 * A row: { id, now?, listen?, leaving }, with the track that plays as `now`.
 */
export const createRows = () => {
  let rows = [];
  let nextId = 0;
  return {
    update(now, listens, time = Date.now()) {
      const before = rows.filter(
        ({ leftAt }) => leftAt === undefined || time - leftAt < KEEP,
      );
      const free = new Set(before);
      const take = test => {
        const row = before.find(row => free.has(row) && test(row));
        if (row) free.delete(row);
        return row?.id ?? nextId++;
      };
      const next = [];
      if (now) {
        const top = before.find(({ leaving }) => !leaving);
        next.push({
          // its own row; or that of its listen, when it is at the top already
          id: take(
            row =>
              row.now?.id === now.id ||
              (row === top && !!row.listen && isListenOf(now, row.listen)),
          ),
          now,
          leaving: false,
        });
      }
      for (const listen of listens) {
        const id = take(row =>
          row.listen
            ? isSameListen(row.listen, listen)
            : isListenOf(row.now, listen),
        );
        next.push({ id, listen, leaving: false });
      }
      // what left stays below the row it was below
      before.forEach((row, index) => {
        if (!free.has(row)) return;
        const above = before[index - 1];
        const at = above ? next.findIndex(({ id }) => id === above.id) : -1;
        next.splice(at + 1, 0, {
          ...row,
          leaving: true,
          leftAt: row.leftAt ?? time,
        });
      });
      rows = next;
      return rows;
    },
    /** Another list: none of its rows are those of this one. */
    clear() {
      rows = [];
    },
  };
};
