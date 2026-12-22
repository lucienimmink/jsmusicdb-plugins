/**
 * The remembered tracks, newest first, in the plugin's storage on this
 * device. Storage has no events, so the store tells the page, the home panel
 * and the settings page itself when the tracks change.
 */
const KEY = 'remembered';
const MOST = 50;
/** A track id as JSMusicDB has them since its collection format 2. */
const CURRENT_ID = /^[0-9a-f]{16}$/;

export function createStore(host) {
  const changes = new EventTarget();
  const list = async () => (await host.storage.get(KEY)) ?? [];

  /**
   * The tracks with the ids the collection has now. Ids saved before
   * JSMusicDB's collection format 2 are longer; the app still finds a track
   * by one, and gives it back with its new id.
   */
  const current = async track => {
    if (CURRENT_ID.test(track.id)) return track;
    return (await host.library.track(track.id).catch(() => {})) ?? track;
  };
  const refresh = known => Promise.all(known.map(current));

  // one change at a time, so two at once do not undo each other
  let last = Promise.resolve();
  const change = edit => {
    const next = last.then(async () => {
      await host.storage.set(KEY, edit(await refresh(await list())));
      changes.dispatchEvent(new Event('change'));
    });
    last = next.catch(() => {});
    return next;
  };

  return {
    list,
    /** Adds the tracks that are not there yet; the oldest make room. */
    add: tracks =>
      change(known => {
        const ids = new Set(known.map(({ id }) => id));
        const added = tracks.filter(({ id }) => !ids.has(id));
        return [...added, ...known].slice(0, MOST);
      }),
    /** Forgets a track, also by the id it had before the store refreshed. */
    remove: async id => {
      const { id: now } = await current({ id });
      return change(known => known.filter(track => track.id !== now));
    },
    clear: () => change(() => []),
    onChange: (listener, { signal }) =>
      changes.addEventListener('change', () => void listener(), { signal }),
  };
}
