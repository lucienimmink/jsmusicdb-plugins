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

/** Draws the player in the window of `container`, until the signal aborts. */
export function show(host, container, signal) {
  const { html, render, nothing } = host.lit;
  const { player } = host;
  const high = container.ownerDocument.defaultView.matchMedia(HIGH);
  /** Where the slider is dragged to, in seconds. */
  let dragged;
  /** Stops the visualizer that shows. */
  let visualizer;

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

  const seekBar = track => {
    const at = Math.min(dragged ?? player.currentTime(), track.duration);
    return html`<div class="seek">
      <span class="time">${clock(at)}</span>
      <input
        type="range"
        min="0"
        max=${track.duration}
        step="1"
        .value=${String(Math.floor(at))}
        style="--value: ${(at / track.duration) * 100}%"
        aria-label="Position"
        aria-valuetext="${clock(at)} of ${clock(track.duration)}"
        @input=${event => {
          dragged = Number(event.target.value);
          draw();
        }}
        @change=${event => {
          dragged = undefined;
          player.seek(Number(event.target.value));
        }}
      />
      <span class="time">${clock(track.duration)}</span>
    </div>`;
  };

  const draw = () => {
    if (signal.aborted) return;
    const track = player.currentTrack();
    const plays = player.state === 'playing';
    const stopped = !track || player.state === 'stopped';
    render(
      html`<main class="player ${player.art ? 'with-art' : ''}">
        <div class="stage">
          <div class="visualizer"></div>
          ${
            player.art && !stopped
              ? html`<img class="art" src=${player.art} alt="" />`
              : nothing
          }
        </div>
        ${
          stopped
            ? html`<p class="titles" role="status">Nothing plays.</p>`
            : html`<div class="titles">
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
                </div>
                ${track.duration ? seekBar(track) : nothing}`
        }
      </main>`,
      container,
    );
  };

  /** Only while there is room for it: it takes work to draw. */
  const syncVisualizer = () => {
    const wanted = high.matches && host.settings.get('visualizer');
    if (!!visualizer === !!wanted) return;
    visualizer?.abort();
    visualizer = undefined;
    if (!wanted) return;
    visualizer = new AbortController();
    void host.nowPlayingVisualizers.show(
      container.querySelector('.visualizer'),
      { signal: AbortSignal.any([signal, visualizer.signal]) },
    );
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
  host.settings.on('change', syncVisualizer, { signal });
  high.addEventListener('change', syncVisualizer, { signal });
  draw();
  syncVisualizer();
}
