/**
 * The dialog of the button on the artist page: similar artists according to
 * Last.fm, as far as they are in the collection. The app's dialog has the
 * title, the close button and the classes of a boxed list.
 */
export function openSimilar(host, artist) {
  const { css, html, render } = host.lit;

  const find = async () => {
    const { similarartists } = await host.lastfm.get('artist.getSimilar', {
      artist: artist.name,
      autocorrect: '1',
      limit: '100',
    });
    // Last.fm gives a single result as an object, not as a list
    const names = [similarartists?.artist ?? []].flat().map(({ name }) => name);
    // one answer per name, undefined for what is not in the collection
    const found = await host.library.match(
      names.map(name => ({ artist: name })),
    );
    return found.filter(Boolean);
  };

  const artistRow = ({ name, albums, mbid, path }) =>
    html`<li class="row">
      <album-art
        artist=${name}
        mbid=${mbid ?? ''}
        dimension="70"
        static
      ></album-art>
      <span class="row-text">
        <a class="row-title" href=${path}>${name}</a>
      </span>
      <span class="tag">${albums} ${albums === 1 ? 'album' : 'albums'}</span>
    </li>`;

  return host.dialog.open({
    title: `Similar to ${artist.name}`,
    styles: [
      host.styles.layout,
      host.styles.tag,
      css`
        loading-indicator {
          display: block;
          width: 64px;
          margin: 2rem auto;
        }
      `.styleSheet,
    ].filter(Boolean),
    async render(container, signal) {
      render(
        html`<loading-indicator
          label="Looking for similar artists"
        ></loading-indicator>`,
        container,
      );
      let content;
      try {
        const artists = await find();
        content = artists.length
          ? html`<ul class="boxed-list">
              ${artists.map(artistRow)}
            </ul>`
          : html`<p class="muted">No similar artists in your collection.</p>`;
      } catch (error) {
        console.warn('Similar artists: none found', error);
        content = html`<p>Last.fm could not be reached.</p>`;
      }
      // closed while it was looking
      if (!signal.aborted) render(content, container);
    },
  });
}
