/**
 * The home panel: the last remembered tracks. The app gives it a heading, a
 * link and the shared classes, so it only draws. An empty panel takes no room.
 */
import { trackRow } from './track-row.js';

export async function drawPanel(host, store, container, signal) {
  const { html, nothing, render } = host.lit;

  const draw = async () => {
    const tracks = (await store.list()).slice(0, host.settings.get('shown'));
    if (signal.aborted) return;
    render(
      tracks.length
        ? html`<ul class="boxed-list">
            ${tracks.map(track => trackRow(host, track))}
          </ul>`
        : nothing,
      container,
    );
  };

  // `signal` aborts when the panel goes, and these stop with it
  host.settings.on('change', draw, { signal });
  store.onChange(draw, { signal });
  // the app keeps the panel's room free until this is done
  await draw();
}
