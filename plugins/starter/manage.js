/**
 * The settings page, in Preferences › Plugins › Starter: for settings that do
 * not fit the rows of plugin.json, such as a list to manage. The app gives it
 * a title and a back button.
 */
import { elementName } from './element.js';

/** The plugin's host and store, as in page.js. */
let current;

export function define(host, store) {
  current = { host, store };
  const name = elementName(host, 'manage');
  if (customElements.get(name)) return;
  const { LitElement, html, css } = host.lit;

  class StarterManage extends LitElement {
    static properties = { _tracks: { state: true } };
    static styles = [
      host.styles.boxedList,
      host.styles.buttons,
      host.styles.smallMuted,
      css`
        :host {
          display: block;
        }
      `,
    ];

    constructor() {
      super();
      this._tracks = undefined;
    }

    connectedCallback() {
      super.connectedCallback();
      const { host, store } = current;
      this._listening = new AbortController();
      const signal = AbortSignal.any([this._listening.signal, host.signal]);
      const load = async () => (this._tracks = await store.list());
      store.onChange(load, { signal });
      void load();
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._listening.abort();
    }

    _clear() {
      if (confirm('Forget every remembered track?')) void current.store.clear();
    }

    render() {
      if (!this._tracks) return html``;
      if (!this._tracks.length) {
        return html`<p class="muted">Nothing remembered yet.</p>`;
      }
      return html`<ul class="boxed-list">
          ${this._tracks.map(
            track =>
              html`<li class="row">
                <span class="row-text">
                  <span class="row-title">${track.title}</span>
                  <span class="row-subtitle">${track.artist}</span>
                </span>
                <span class="row-suffix">
                  <button
                    class="btn btn-secondary"
                    aria-label="Forget ${track.title}"
                    @click=${() => void current.store.remove(track.id)}
                  >
                    Forget
                  </button>
                </span>
              </li>`,
          )}
        </ul>
        <p>
          <button class="btn btn-destructive" @click=${this._clear}>
            Forget all
          </button>
        </p>`;
    }
  }
  customElements.define(name, StarterManage);
}
