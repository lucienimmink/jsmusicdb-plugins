/**
 * The overlay over the art on Now playing: facts about the playing track and
 * the time that is left. The app draws the button that opens it, and calls
 * this each time it opens. The shared classes are there already.
 */
const time = seconds => {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function drawDetails(host, container, signal) {
  const { html, nothing, render } = host.lit;
  const { player } = host;

  const property = (title, value) =>
    value
      ? html`<li class="row property">
          <span class="row-title">${title}</span>
          <span class="row-subtitle">${value}</span>
        </li>`
      : nothing;

  const draw = () => {
    const track = player.currentTrack();
    render(
      track
        ? html`<div style="padding: 1rem">
            <ul class="boxed-list">
              ${property('Title', track.title)}
              ${property('Artist', track.artist)}
              ${property('Album', track.album)} ${property('Year', track.year)}
              ${property('File type', track.type)}
              ${property(
                'Time left',
                time(track.duration - player.currentTime()),
              )}
            </ul>
            <p>
              <button class="btn btn-secondary" @click=${() => player.seek(0)}>
                Start over
              </button>
            </p>
          </div>`
        : nothing,
      container,
    );
  };

  // `progress` comes once a second while it plays; `seek` also when paused
  for (const type of ['track-change', 'playback-state', 'progress', 'seek']) {
    player.on(type, draw, { signal });
  }
  draw();
}
