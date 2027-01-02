import { clock } from './time.js';

/** From here the window has the art above the rest: see styles.js. */
export const HIGH = '(min-height: 220px)';

/** The app's own icons, which a skin can replace by those of its system. */
const ICONS = {
  previous: ['M5 5v14', 'm18 5-11 7 11 7Z'],
  next: ['M19 5v14', 'm6 5 11 7-11 7Z'],
  play: [
    '',
    'M8 5.5a1 1 0 0 1 1.5-.9l9.3 6.5a1.1 1.1 0 0 1 0 1.8l-9.3 6.5a1 1 0 0 1-1.5-.9Z',
  ],
  pause: ['', 'M6 4h4v16H6ZM14 4h4v16h-4Z'],
};

/**
 * Draws the player in the window of `container`, until the signal aborts.
 * `choice.overlay` is the key of what shows in place of the visualizer, such
 * as the lyrics of another plugin.
 */
export function show(host, container, signal, choice) {
  const { html, render, nothing } = host.lit;
  const { player } = host;
  const high = container.ownerDocument.defaultView.matchMedia(HIGH);
  /** The app's own seek bar. */
  const bar = container.ownerDocument.createElement('div');
  bar.className = 'bar';
  player.showSeekBar(bar, { signal });
  /** The blurred art behind it all, with a skin that has frosted glass. */
  const backdrop = container.ownerDocument.createElement('div');
  backdrop.className = 'backdrop';
  // an app from before it had this
  player.showBackdrop?.(backdrop, { signal });
  /** What other plugins add to Now playing, as the app's own menu. */
  const extras = container.ownerDocument.createElement('span');
  extras.className = 'extras';
  const menu = host.nowPlayingMenu.show(extras, {
    signal,
    overlay: choice.overlay,
    onOverlay: key => choose(key),
  });
  const choose = key => {
    choice.overlay = key;
    void host.storage.set('overlay', key ?? '');
    sync();
  };
  /** With the button in its title bar. */
  const closeOverlay = () => {
    choose(undefined);
    menu.setOverlay(undefined);
    // the focus went with the button
    extras.firstElementChild?.focus();
  };
  // not the menu of the browser, which has nothing for a player
  container.addEventListener('contextmenu', event => menu.open(event), {
    signal,
  });
  // nor on a message or a dialog, which the app puts beside the player
  container.ownerDocument.addEventListener(
    'contextmenu',
    event => event.shiftKey || event.preventDefault(),
    { signal },
  );
  /** What shows above the rest, and what stops it. */
  let stage;

  const icon = name => {
    const [line, shape] = ICONS[name];
    return html`<svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d=${line} />
      <path d=${shape} fill="currentColor" stroke="none" />
    </svg>`;
  };
  const button = (name, label, run, type = '') =>
    html`<button
      class="btn ${type}"
      aria-label=${label}
      title=${label}
      @click=${run}
    >
      ${icon(name)}
    </button>`;

  /** The app itself, on Now playing when there is something there. */
  const openApp = () =>
    host.floatingWindow.showApp(player.currentTrack() ? '/playing' : undefined);

  const seekBar = track =>
    html`<div class="seek">
      <span class="play-time">${clock(player.currentTime())}</span>
      ${bar}
      <span class="play-time">${clock(track.duration)}</span>
    </div>`;

  const draw = () => {
    if (signal.aborted) return;
    const track = player.currentTrack();
    const plays = player.state === 'playing';
    const stopped = !track || player.state === 'stopped';
    render(
      html`<main class="player ${player.art ? 'with-art' : ''}">
        ${backdrop}
        <div class="glass player-glass"></div>
        <div class="stage">
          <div class="visualizer"></div>
          ${
            player.art && !stopped
              ? html`<button
                  class="art"
                  aria-label="Open JSMusicDB"
                  title="Open JSMusicDB"
                  @click=${openApp}
                >
                  <img src=${player.art} alt="" />
                </button>`
              : nothing
          }
        </div>
        ${
          stopped
            ? html`<p class="titles" role="status" @click=${openApp}>
                Nothing plays.
              </p>`
            : html`<div class="titles" @click=${openApp}>
                  <h1 title=${track.title}>${track.title}</h1>
                  <p title=${track.artist}>${track.artist}</p>
                </div>
                <div class="controls">
                  ${button('previous', 'Previous track', () => player.previous())}
                  ${button(
                    plays ? 'pause' : 'play',
                    plays ? 'Pause' : 'Play',
                    () => player.togglePlayPause(),
                    'play',
                  )}
                  ${button('next', 'Next track', () => player.next())}
                  ${high.matches ? extras : nothing}
                </div>
                ${track.duration ? seekBar(track) : nothing}`
        }
      </main>`,
      container,
    );
  };

  /** Only while there is room for it: it takes work to draw. */
  const sync = () => {
    const overlay = host.nowPlayingOverlays
      .list()
      .find(({ key }) => key === choice.overlay)?.key;
    const wanted = !high.matches
      ? undefined
      : (overlay ??
        (host.settings.get('visualizer') ? 'visualizer' : undefined));
    if (stage?.shows !== wanted) {
      stage?.controller.abort();
      stage = wanted && { shows: wanted, controller: new AbortController() };
      // text needs the room that large art would take: see styles.js
      if (stage && overlay)
        container.style.setProperty('--now-playing-art', 'small');
      else container.style.removeProperty('--now-playing-art');
      if (stage) {
        const element = container.querySelector('.visualizer');
        const options = {
          signal: AbortSignal.any([signal, stage.controller.signal]),
        };
        if (overlay) {
          host.nowPlayingOverlays.show(overlay, element, {
            ...options,
            onClose: closeOverlay,
          });
        } else void host.nowPlayingVisualizers.show(element, options);
      }
    }
    draw();
  };

  for (const type of [
    'track-change',
    'playback-state',
    'progress',
    'seek',
    'art-change',
  ]) {
    player.on(type, draw, { signal });
  }
  host.settings.on('change', sync, { signal });
  host.nowPlayingOverlays.on('change', sync, { signal });
  high.addEventListener('change', sync, { signal });
  draw();
  sync();
}
