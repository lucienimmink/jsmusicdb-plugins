/**
 * Beat ripples: a visualizer for Now playing. What draws it is only loaded when it
 * is the one that is chosen in Preferences. See README.md.
 */
export function activate(host) {
  host.nowPlayingVisualizers.define(
    'beat-ripples',
    async (container, visualizer) => {
      const { show } = await import('./view.js');
      if (!visualizer.signal.aborted) show(host, container, visualizer);
    },
  );
}
