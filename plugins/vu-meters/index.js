/**
 * VU meters: two visualizers for Now playing, modern and classic ones, each
 * with a meter for the left and one for the right channel. The app shows the
 * one that is chosen in Preferences; what draws it is only loaded then. See
 * README.md.
 */
export function activate(host) {
  for (const look of ['modern', 'classic']) {
    host.nowPlayingVisualizers.define(look, async (container, visualizer) => {
      const { show } = await import('./view.js');
      if (!visualizer.signal.aborted) show(host, container, visualizer, look);
    });
  }
}
