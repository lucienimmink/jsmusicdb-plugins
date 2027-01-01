/**
 * Mini player: a Now playing button that opens a small player in a window on
 * top of other apps. What is in the window is in view.js. See README.md.
 */
import { styles } from './styles.js';
import { show } from './view.js';

/** With the art and a visualizer around it, or as low as a player bar. */
const HIGH = { width: 340, height: 400 };
const LOW = { width: 440, height: 120 };

export function activate(host) {
  let open;
  /** What shows in place of the visualizer: kept on the device. */
  const choice = { overlay: undefined };
  void host.storage.get('overlay').then(key => (choice.overlay ??= key));
  host.nowPlayingActions.define('open', {
    /** Opens the window, or closes the one that is open. */
    async run() {
      if (open && !open.signal.aborted) {
        open.close();
        return;
      }
      open = await host.floatingWindow.open({
        title: 'JSMusicDB',
        lang: 'en',
        ...(host.settings.get('visualizer') || choice.overlay ? HIGH : LOW),
        styles: [styles(host.lit.css).styleSheet],
        render: (container, signal) => show(host, container, signal, choice),
      });
    },
  });
  // on a phone, and in Safari
  host.nowPlayingActions.setHidden('open', !host.floatingWindow.available);
}
