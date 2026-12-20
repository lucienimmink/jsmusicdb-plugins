/**
 * Spectrum analyser: two visualizers for Now playing, bars in the accent
 * colour and classic LEDs. The app shows the one that is chosen in
 * Preferences; what draws it is only loaded then. See README.md.
 */
export function activate(host) {
  for (const look of ['bars', 'leds']) {
    host.nowPlayingVisualizers.define(look, async (container, visualizer) => {
      const { show } = await import('./view.js');
      if (!visualizer.signal.aborted) show(host, container, visualizer, look);
    });
  }
}
