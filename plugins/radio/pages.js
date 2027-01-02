/** The radios on the playlists page. */

const row = ({ html, nothing }, text, button, onClick) => html`
  <div class="row">
    <span class="row-text" role="status">
      <span class="row-title">${text}</span>
    </span>
    ${
      button
        ? html`<button class="btn btn-secondary" @click=${onClick}>
            ${button}
          </button>`
        : nothing
    }
  </div>
`;

/**
 * Makes a radio with `make(options)` and shows it, and draws how far it is
 * with `draw(text, button)`.
 */
const present = async (host, source, continueWith, make, draw) => {
  const number = value => value.toLocaleString(host.language);
  draw('Making a radio…');
  let radio;
  try {
    radio = await make(count =>
      draw(`Making a radio: ${number(count)} of ${number(source.max)} tracks`),
    );
  } catch (error) {
    if (source.signal.aborted) return;
    console.error('Unable to make a radio:', error);
    draw('The radio could not be made', 'Try again');
    return;
  }
  if (source.signal.aborted) return;
  const { length } = radio.tracks;
  draw(
    length
      ? `${number(length)} ${length === 1 ? 'track' : 'tracks'} from your collection`
      : 'Your collection has no music for this radio',
    'Refresh',
  );
  await source.show({ ...radio, continueWith });
};

export function definePages(host, stations) {
  const { html, render, nothing } = host.lit;

  host.playlistSources.define('preference', async (container, source) => {
    const { signal, max } = source;
    const make = onProgress =>
      stations.byPreference({ max, signal, onProgress });
    const show = () => present(host, source, 'preference', make, draw);
    const draw = (text, button) =>
      render(
        html`<div class="boxed-list">
          ${row(host.lit, text, button, show)}
        </div>`,
        container,
      );
    await show();
  });

  host.playlistSources.define('artist', async (container, source) => {
    const artists = await host.library.artists();
    if (source.signal.aborted) return;
    let latest;
    const draw = (text, button) =>
      render(
        html`<div class="boxed-list">
          <label class="row">
            <span class="row-text">
              <span class="row-title">Start with this artist</span>
              <span class="row-subtitle"
                >Plays this artist and similar ones</span
              >
            </span>
            <select @change=${event => choose(event.target.value)}>
              <option value="" disabled selected>Choose an artist</option>
              ${artists.map(
                ({ name }) => html`<option value=${name}>${name}</option>`,
              )}
            </select>
          </label>
          ${text ? row(host.lit, text, button, () => choose(latest.name)) : nothing}
        </div>`,
        container,
      );
    const choose = async name => {
      // another artist ends the radio that is being made
      latest?.controller.abort();
      const controller = new AbortController();
      latest = { name, controller };
      const signal = AbortSignal.any([source.signal, controller.signal]);
      const { max } = source;
      await present(
        host,
        { max, signal, show: playlist => source.show(playlist) },
        'artist',
        onProgress => stations.byArtist(name, { max, signal, onProgress }),
        draw,
      );
    };
    draw();
  });

  // these need Last.fm: the one the app's key, the other an account
  host.playlistSources.setHidden('artist', !host.lastfm.available);
  const follow = () =>
    host.playlistSources.setHidden(
      'preference',
      !host.lastfm.available || !host.accounts.linked.includes('lastfm'),
    );
  follow();
  host.on('account-change', follow);
}
