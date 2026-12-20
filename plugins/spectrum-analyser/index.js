/**
 * Spectrum analyser: three visualizers for Now playing, bars in the accent
 * colour, classic LEDs and a stereo spectrogram. The app shows the one that is
 * chosen in Preferences; what draws it is only loaded then. See README.md.
 */
export function activate(host) {
  for (const look of ['bars', 'leds']) {
    host.nowPlayingVisualizers.define(look, async (container, visualizer) => {
      const { show } = await import('./view.js');
      if (!visualizer.signal.aborted) show(host, container, visualizer, look);
    });
  }
  host.nowPlayingVisualizers.define(
    'spectrogram',
    async (container, visualizer) => {
      const { show } = await import('./spectrogram.js');
      if (!visualizer.signal.aborted) show(host, container, visualizer);
    },
  );
}
