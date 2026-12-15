/**
 * Starter: every part of a plugin in one small example.
 * - a page at /plugins/starter/remembered, with the remembered tracks;
 * - a home panel with the last of them, styled with the app's classes;
 * - a Now playing button that remembers the playing track;
 * - settings rows, which Preferences › Plugins shows from plugin.json;
 * - plugin storage, kept on this device.
 */
const KEY = 'remembered';

export function activate(host) {
  const { html, LitElement, css, render, nothing } = host.lit;

  const remembered = async () => (await host.storage.get(KEY)) ?? [];

  /**
   * One track as a row of a boxed list, as Preferences draws its rows. The
   * classes come from host.styles.boxedList; the page adopts it, and a home
   * panel has it already.
   *
   * The album art is the app's own <album-art> element: it looks the art up
   * as the app does, shares what the app already found and shows a
   * placeholder when there is none. host.styles.layout sizes it in a row.
   */
  const trackRow = track =>
    html`<li class="row">
      <album-art
        artist=${track.albumArtist || track.artist}
        album=${track.album}
        mbid=${track.mbid ?? ''}
        dimension="70"
        static
      ></album-art>
      <span class="row-text">
        <a class="row-title" href=${track.path}>${track.title}</a>
        <span class="row-subtitle"
          >${[track.artist, track.album].filter(Boolean).join(' · ')}</span
        >
      </span>
    </li>`;

  /** The page: a custom element whose name starts with the plugin's id. */
  class StarterPage extends LitElement {
    static properties = { tracks: { state: true } };
    static styles = [
      host.styles.container,
      host.styles.headers,
      host.styles.boxedList,
      host.styles.buttons,
      host.styles.smallMuted,
      host.styles.layout,
      css`
        :host {
          display: block;
        }
      `,
    ];

    constructor() {
      super();
      this.tracks = [];
    }

    connectedCallback() {
      super.connectedCallback();
      remembered().then(tracks => (this.tracks = tracks));
    }

    play() {
      host.player.playTracks(this.tracks.map(track => track.id));
    }

    render() {
      // a page as the app's own: a heading, and a section under it
      return html`<div class="container container-block">
        <h2 class="header">${host.settings.get('greeting')}!</h2>
        <div class="section">
          ${
            this.tracks.length
              ? html`<ul class="boxed-list">
                    ${this.tracks.map(trackRow)}
                  </ul>
                  <p>
                    <button class="btn btn-primary" @click=${() => this.play()}>
                      Play them
                    </button>
                  </p>`
              : html`<p class="muted">
                  Choose the star on Now playing to remember a track here.
                </p>`
          }
        </div>
      </div>`;
    }
  }
  // An update loads the new version without a reload, and the browser keeps
  // an element once defined. A name per version lets the new page show at
  // once; the check covers loading the same version again.
  const element = `starter-page-${host.plugin.version
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
  if (!customElements.get(element)) {
    customElements.define(element, StarterPage);
  }
  host.pages.define('/remembered', { element });

  // a home panel is a .section with the shared classes already: just draw
  host.homePanels.define('plays', async (container, signal) => {
    const draw = async () => {
      const tracks = (await remembered()).slice(0, host.settings.get('shown'));
      render(
        tracks.length
          ? html`<ul class="boxed-list">
                ${tracks.map(trackRow)}
              </ul>
              <p class="small muted">
                <a href="/plugins/starter/remembered">All remembered tracks</a>
              </p>`
          : nothing,
        container,
      );
    };
    await draw();
    host.settings.on('change', draw, { signal });
  });

  host.nowPlayingActions.define('remember', {
    async run(track) {
      if (!track) return;
      const tracks = await remembered();
      if (!tracks.some(known => known.id === track.id)) {
        await host.storage.set(KEY, [track, ...tracks].slice(0, 50));
      }
      host.notify(`Remembered ${track.title}`);
    },
  });
}
