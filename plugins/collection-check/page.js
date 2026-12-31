/** The page: the checks with their numbers, and the albums of one. */
import { check } from './checks.js';

/** How many rows are drawn at first, and with each More. */
const STEP = 100;

let current;

export function define(host, tracks) {
  current = { host, tracks };
  if (customElements.get('collection-check-page')) return;
  const { LitElement, css, html, nothing } = host.lit;

  class CollectionCheckPage extends LitElement {
    static properties = {
      params: { attribute: false },
      _checks: { state: true },
      _failed: { state: true },
      _shown: { state: true },
    };
    static styles = [
      host.styles.container,
      host.styles.pageTitle,
      host.styles.headers,
      host.styles.boxedList,
      host.styles.buttons,
      host.styles.layout,
      host.styles.smallMuted,
      host.styles.statusPage,
      host.styles.toggleGroup,
      css`
        :host {
          display: block;
        }
        /* the checks that don't fit are a swipe away */
        .toggle-group {
          overflow-x: auto;
          scrollbar-width: none;
          > a {
            flex: 1 0 auto;
            &[aria-current] {
              scroll-initial-target: nearest;
            }
          }
        }
        a.row {
          color: inherit;
          text-decoration: none;
          &:hover {
            background: var(--hover-bg);
          }
        }
      `,
    ];

    constructor() {
      super();
      this.params = {};
      this._shown = STEP;
    }

    connectedCallback() {
      super.connectedCallback();
      this._listening = new AbortController();
      const { host } = current;
      const signal = AbortSignal.any([this._listening.signal, host.signal]);
      host.on('library-refresh', () => void this._load(), { signal });
      void this._load();
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._listening.abort();
    }

    willUpdate(changed) {
      if (changed.has('params')) this._shown = STEP;
    }

    async _load() {
      this._failed = false;
      try {
        this._checks = check(await current.tracks());
      } catch (error) {
        console.error('Unable to check the collection:', error);
        this._failed = true;
      }
    }

    _renderStatus(content) {
      return html`<div class="container status-page">${content}</div>`;
    }

    render() {
      if (this._failed) {
        return this._renderStatus(
          html`<h3 class="status-title">Your collection could not be read</h3>
            <p>
              <button class="btn btn-secondary" @click=${this._load}>
                Try again
              </button>
            </p>`,
        );
      }
      if (!this._checks) {
        return this._renderStatus(
          html`<div class="status-icon">
            <loading-indicator
              label="Checking your collection"
            ></loading-indicator>
          </div>`,
        );
      }
      const base = `/plugins/${current.host.plugin.id}`;
      const number = value => value.toLocaleString(current.host.language);
      const open =
        this._checks.find(({ id }) => id === this.params?.check) ??
        this._checks[0];
      const more = open.rows.length - this._shown;
      return html`<div class="container container-block">
        <h2 class="page-title">Collection check</h2>
        <h2 class="header">${open.title} (${number(open.rows.length)})</h2>
        <div class="section">
          <nav class="toggle-group" aria-label="Checks">
            ${this._checks.map(
              ({ id, title, rows }) =>
                html`<a
                  href="${base}/${id}"
                  aria-current=${id === open.id ? 'page' : nothing}
                  >${title} (${number(rows.length)})</a
                >`,
            )}
          </nav>
          <p class="muted">${open.about}</p>
          ${
            open.rows.length
              ? html`<ul class="boxed-list">
                  ${open.rows.slice(0, this._shown).map(
                    ({ name, artist, path, detail }) =>
                      html`<li>
                        <a class="row" href=${path}>
                          <span class="row-text">
                            <span class="row-title">${name}</span>
                            <span class="row-subtitle"
                              >${[artist, detail].filter(Boolean).join(' · ')}</span
                            >
                          </span>
                        </a>
                      </li>`,
                  )}
                </ul>`
              : html`<p>Nothing found: all is well here.</p>`
          }
          ${
            more > 0
              ? html`<p>
                  <button
                    class="btn btn-secondary"
                    @click=${() => (this._shown += STEP)}
                  >
                    Show more (${number(more)})
                  </button>
                </p>`
              : nothing
          }
        </div>
      </div>`;
    }
  }
  customElements.define('collection-check-page', CollectionCheckPage);
}
