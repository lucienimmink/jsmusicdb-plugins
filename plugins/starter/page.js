/**
 * The page: the remembered tracks, in the order its address asks for. The app
 * sets `params` from the address: {} at /remembered and { order: 'artist' } at
 * /remembered/artist.
 */
import { elementName } from './element.js';
import { trackRow } from './track-row.js';

const ORDERS = [
  { id: undefined, label: 'Newest first' },
  { id: 'artist', label: 'By artist' },
];

/**
 * The plugin's host and store. An element is defined once, but the plugin can
 * be turned off and on again, which gives it a new host.
 */
let current;

export function define(host, store) {
  current = { host, store };
  const name = elementName(host, 'page');
  if (customElements.get(name)) return;
  const { LitElement, html, css, nothing } = host.lit;

  class StarterPage extends LitElement {
    static properties = {
      params: { attribute: false },
      /** Undefined until they are read from storage. */
      _tracks: { state: true },
    };
    static styles = [
      host.styles.container,
      host.styles.pageTitle,
      host.styles.headers,
      host.styles.boxedList,
      host.styles.buttons,
      host.styles.layout,
      host.styles.statusPage,
      host.styles.tag,
      host.styles.toggleGroup,
      css`
        :host {
          display: block;
        }
      `,
    ];

    constructor() {
      super();
      this.params = {};
      this._tracks = undefined;
    }

    connectedCallback() {
      super.connectedCallback();
      const { host, store } = current;
      // listen while the page shows, and no longer than the plugin runs
      this._listening = new AbortController();
      const signal = AbortSignal.any([this._listening.signal, host.signal]);
      const load = async () => (this._tracks = await store.list());
      store.onChange(load, { signal });
      host.settings.on('change', () => this.requestUpdate(), { signal });
      void load();
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._listening.abort();
    }

    get _order() {
      return ORDERS.find(({ id }) => id === this.params?.order)?.id;
    }

    get _sorted() {
      if (this._order !== 'artist') return this._tracks;
      return this._tracks.toSorted((a, b) =>
        a.artist.localeCompare(b.artist, current.host.language),
      );
    }

    _play() {
      void current.host.player.playTracks(this._sorted.map(({ id }) => id));
    }

    _renderOrders() {
      const base = `/plugins/${current.host.plugin.id}/remembered`;
      return html`<nav class="toggle-group" aria-label="Order">
        ${ORDERS.map(
          ({ id, label }) =>
            html`<a
              href=${id ? `${base}/${id}` : base}
              aria-current=${id === this._order ? 'page' : nothing}
              >${label}</a
            >`,
        )}
      </nav>`;
    }

    render() {
      if (!this._tracks) {
        return html`<div class="container status-page">
          <div class="status-icon">
            <loading-indicator
              label="Loading the remembered tracks"
            ></loading-indicator>
          </div>
        </div>`;
      }
      if (!this._tracks.length) {
        return html`<div class="container status-page">
          <h3 class="status-title">Nothing remembered yet</h3>
          <p class="status-description">
            Choose the star on Now playing or on an album to remember tracks
            here.
          </p>
        </div>`;
      }
      // a page as the app's own: a title, a heading, and a section under it
      return html`<div class="container container-block">
        <h2 class="page-title">Remembered tracks</h2>
        <h2 class="header">${current.host.settings.get('greeting')}!</h2>
        <div class="section">
          ${this._renderOrders()}
          <ul class="boxed-list">
            ${this._sorted.map(track =>
              trackRow(
                current.host,
                track,
                track.type ? html`<span class="tag">${track.type}</span>` : '',
              ),
            )}
          </ul>
          <p>
            <button class="btn btn-primary" @click=${this._play}>
              Play them
            </button>
          </p>
        </div>
      </div>`;
    }
  }
  customElements.define(name, StarterPage);
}
