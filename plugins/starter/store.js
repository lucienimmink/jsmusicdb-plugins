/**
 * The remembered tracks, newest first, in the plugin's storage on this
 * device. Storage has no events, so the store tells the page, the home panel
 * and the settings page itself when the tracks change.
 */
const KEY = 'remembered';
const MOST = 50;

export function createStore(host) {
  const changes = new EventTarget();
  const list = async () => (await host.storage.get(KEY)) ?? [];

  // one change at a time, so two at once do not undo each other
  let last = Promise.resolve();
  const change = edit => {
    const next = last.then(async () => {
      await host.storage.set(KEY, edit(await list()));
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
    remove: id => change(known => known.filter(track => track.id !== id)),
    clear: () => change(() => []),
    onChange: (listener, { signal }) =>
      changes.addEventListener('change', () => void listener(), { signal }),
  };
}
