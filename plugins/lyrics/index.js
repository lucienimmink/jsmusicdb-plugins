/**
 * Lyrics: an overlay on Now playing with the lyrics of the playing track,
 * which follow the music when they are timed. The app draws the button that
 * shows and hides it. Lyrics are only looked up while it shows. See README.md.
 */
export function activate(host) {
  host.nowPlayingOverlays.define('lyrics', async (container, signal) => {
    const { define } = await import('./view.js');
    if (signal.aborted) return;
    const view = document.createElement(define(host));
    view.host = host;
    container.append(view);
  });
}
