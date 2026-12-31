/** The settings page: the chosen headphones, and a search in AutoEQ's list. */
import { search } from './profiles.js';

const SHOWN = 30;

let current;

export function define(host, model) {
  current = { host, model };
  if (customElements.get('autoeq-headphones')) return;
  const { LitElement, css, html, nothing } = host.lit;

  class AutoeqHeadphones extends LitElement {
    static properties = {
      _profiles: { state: true },
      _failed: { state: true },
      _query: { state: true },
      _chosen: { state: true },
      _busy: { state: true },
    };
    static styles = [
      host.styles.boxedList,
      host.styles.buttons,
      host.styles.forms,
      host.styles.smallMuted,
      css`
        :host {
          display: grid;
          gap: 0.75rem;
        }
        p {
          margin: 0;
        }
      `,
    ];

    constructor() {
      super();
      this._query = '';
    }

    connectedCallback() {
      super.connectedCallback();
      void this._load();
    }

    async _load() {
      this._failed = false;
      this._chosen = await current.model.chosen();
      try {
        this._profiles = await current.model.list();
      } catch (error) {
        console.error('Unable to read the list of AutoEQ:', error);
        this._failed = true;
      }
    }

    async _run(work) {
      this._busy = true;
      try {
        await work();
      } catch (error) {
        console.error('AutoEQ failed:', error);
        current.host.notify('AutoEQ could not set the equalizer');
      }
      this._chosen = await current.model.chosen();
      this._busy = false;
    }

    _renderFound() {
      if (this._failed) {
        return html`<p>
          The list of headphones could not be read.
          <button class="btn btn-secondary" @click=${this._load}>
            Try again
          </button>
        </p>`;
      }
      if (!this._profiles) {
        return html`<p class="small muted">Reading the list…</p>`;
      }
      if (!this._query.trim()) {
        return html`<p class="small muted">
          ${this._profiles.length.toLocaleString(current.host.language)}
          measurements of headphones and earphones. Search for yours.
        </p>`;
      }
      const found = search(this._profiles, this._query);
      if (!found.length) return html`<p>No headphones by this name.</p>`;
      return html`<ul class="boxed-list">
          ${found.slice(0, SHOWN).map(
            profile =>
              html`<li class="row">
                <span class="row-text">
                  <span class="row-title">${profile.name}</span>
                  <span class="row-subtitle">Measured by ${profile.by}</span>
                </span>
                <span class="row-suffix">
                  <button
                    class="btn btn-secondary"
                    aria-label="Use ${profile.name}, measured by ${profile.by}"
                    ?disabled=${this._busy}
                    @click=${() =>
                      this._run(() => current.model.choose(profile))}
                  >
                    Use
                  </button>
                </span>
              </li>`,
          )}
        </ul>
        ${
          found.length > SHOWN
            ? html`<p class="small muted">
                And ${found.length - SHOWN} more: type more of the name.
              </p>`
            : nothing
        }`;
    }

    render() {
      return html`${
          this._chosen
            ? html`<div class="boxed-list">
                <div class="row">
                  <span class="row-text">
                    <span class="row-title">${this._chosen.name}</span>
                    <span class="row-subtitle"
                      >Measured by ${this._chosen.by}</span
                    >
                  </span>
                  <span class="row-suffix">
                    <button
                      class="btn btn-destructive"
                      ?disabled=${this._busy}
                      @click=${() => this._run(() => current.model.clear())}
                    >
                      Remove
                    </button>
                  </span>
                </div>
              </div>`
            : nothing
        }
        <div class="boxed-list">
          <div class="entry-row">
            <input
              id="autoeq-search"
              type="search"
              placeholder=" "
              autocomplete="off"
              spellcheck="false"
              .value=${this._query}
              @input=${event => (this._query = event.target.value)}
            />
            <label for="autoeq-search">Search headphones</label>
          </div>
        </div>
        ${this._renderFound()}`;
    }
  }
  customElements.define('autoeq-headphones', AutoeqHeadphones);
}
