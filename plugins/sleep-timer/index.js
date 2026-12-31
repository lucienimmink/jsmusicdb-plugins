/**
 * Sleep timer: a Now playing button that opens a dialog to stop the music
 * later. The timer itself is in timer.js.
 */
import { createTimer } from './timer.js';

const MINUTES = [15, 30, 45, 60, 90];
/** A row of a list that is a button. */
const BUTTON =
  'width: 100%; border: 0; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer';

export function activate(host) {
  const { html, render, nothing } = host.lit;
  const timer = createTimer(host);

  const left = () => {
    const state = timer.state();
    if (!state) return undefined;
    if (state.end === 'track') return 'The music stops after this track';
    const minutes = Math.max(1, Math.ceil((state.end - Date.now()) / 60_000));
    return `The music stops in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  };

  host.nowPlayingActions.define('sleep', {
    run() {
      const dialog = host.dialog.open({
        title: 'Sleep timer',
        render(container, signal) {
          const set = (end, message) => {
            timer.set(end);
            host.notify(message);
            dialog.close();
          };
          const draw = () =>
            render(
              html`${
                  left()
                    ? html`<p role="status">${left()}.</p>
                        <p>
                          <button
                            class="btn btn-destructive"
                            @click=${() => {
                              timer.clear();
                              host.notify('The sleep timer is off');
                              dialog.close();
                            }}
                          >
                            Turn off
                          </button>
                        </p>`
                    : nothing
                }
                <ul class="boxed-list">
                  ${MINUTES.map(
                    minutes =>
                      html`<li>
                        <button
                          class="row"
                          style=${BUTTON}
                          @click=${() =>
                            set(
                              Date.now() + minutes * 60_000,
                              `The music stops in ${minutes} minutes`,
                            )}
                        >
                          <span class="row-text">
                            <span class="row-title">${minutes} minutes</span>
                          </span>
                        </button>
                      </li>`,
                  )}
                  <li>
                    <button
                      class="row"
                      style=${BUTTON}
                      @click=${() =>
                        set('track', 'The music stops after this track')}
                    >
                      <span class="row-text">
                        <span class="row-title">End of the track</span>
                      </span>
                    </button>
                  </li>
                </ul>`,
              container,
            );
          draw();
          const ticking = setInterval(draw, 10_000);
          signal.addEventListener('abort', () => clearInterval(ticking), {
            once: true,
          });
        },
      });
    },
  });
}
