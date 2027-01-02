/**
 * The Saved scrobbles page, at /plugins/manual-scrobbling/saved in the app's
 * Plugins view: what waits for each service, with buttons to send, drop and
 * clear, and the list itself.
 */
import { isLinked, NAMES, SERVICES } from './store.js';

/** At most this many rows, so a long list stays quick to show. */
const SHOWN = 300;

/** The plugin's host and store; set again each time the plugin starts. */
let current;

export function define(host, store) {
  current = { host, store };
  if (customElements.get('manual-scrobbling-saved')) return;
  const { LitElement, html, css, nothing } = host.lit;

  class SavedScrobbles extends LitElement {
    static properties = {
      busy: { state: true },
      message: { state: true },
    };
    static styles = [
      host.styles.container,
      host.styles.headers,
      host.styles.buttons,
      host.styles.boxedList,
      host.styles.smallMuted,
      css`
        :host {
          display: block;
        }
        .container {
          flex-direction: column;
          gap: 1rem;
          padding: 1rem;
        }
        .page-title {
          margin: 0;
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
        }
        .message {
          margin: 0;
        }
        .boxed-list {
          list-style: none;
        }
        .tag {
          padding: 0.125rem 0.5rem;
          border-radius: 999px;
          background: var(--background2);
          font-size: 0.75rem;
          white-space: nowrap;
        }
        .row-suffix {
          gap: 0.375rem;
        }
        .remove {
          padding: 0.25rem 0.5rem;
        }
      `,
    ];

    constructor() {
      super();
      this.busy = false;
      this.message = '';
    }

    connectedCallback() {
      super.connectedCallback();
      this.listening = new AbortController();
      const signal = AbortSignal.any([
        this.listening.signal,
        current.host.signal,
      ]);
      const update = () => this.requestUpdate();
      current.store.on('change', update, { signal });
      current.host.on('account-change', update, { signal });
    }
    disconnectedCallback() {
      super.disconnectedCallback();
      this.listening?.abort();
    }

    async send(services) {
      const { store } = current;
      this.busy = true;
      this.message = '';
      const said = [];
      for (const service of services) {
        const { sent, ignored, skipped, error } = await store.send(service);
        const name = NAMES[service];
        if (sent) said.push(`${sent} sent to ${name}.`);
        if (ignored) said.push(`${name} ignored ${ignored}.`);
        if (skipped) said.push(`${skipped} too old for ${name}, kept.`);
        if (error)
          said.push(`${name} failed: ${error.message}. The rest is kept.`);
        if (!sent && !ignored && !skipped && !error)
          said.push(`Nothing for ${name}.`);
      }
      this.message = said.join(' ');
      this.busy = false;
    }

    async clear(service) {
      const what = service ? `the ${NAMES[service]} list` : 'every saved play';
      if (!confirm(`Clear ${what}? They will not be sent.`)) return;
      await current.store.clear(service);
    }

    time(seconds) {
      return new Intl.DateTimeFormat(current.host.language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(seconds * 1000));
    }

    renderService(service, count) {
      const { host } = current;
      if (!count) return nothing;
      const name = NAMES[service];
      if (!isLinked(host, service)) {
        return html`<p class="message small muted">
          ${count} waiting for ${name}. Link ${name} in Accounts to send them.
        </p>`;
      }
      return html`<button
        class="btn btn-primary"
        ?disabled=${this.busy}
        @click=${() => this.send([service])}
      >
        Send ${count} to ${name}
      </button>`;
    }

    renderOld(service) {
      const { store } = current;
      const old = store.oldFor(service);
      if (!old) return nothing;
      const days = Math.round(store.maxAge(service) / (24 * 60 * 60));
      return html`<div class="actions">
        <p class="message small muted">
          ${old} ${old === 1 ? 'play is' : 'plays are'} over ${days} days old.
          ${NAMES[service]} ignores those.
        </p>
        <button
          class="btn btn-secondary"
          ?disabled=${this.busy}
          @click=${() => store.dropOldFor(service)}
        >
          Drop them for ${NAMES[service]}
        </button>
      </div>`;
    }

    render() {
      return html`<div class="container">
        <h2 class="page-title">Saved scrobbles</h2>
        ${this.renderBody()}
      </div>`;
    }

    renderBody() {
      const { host, store } = current;
      const counts = store.counts();
      const entries = store.entries();
      const sendable = SERVICES.filter(
        service => counts[service] && isLinked(host, service),
      );
      if (
        !entries.length &&
        !SERVICES.some(service => isLinked(host, service))
      ) {
        return html`<p class="message small muted">
          Link an account, such as Last.fm or ListenBrainz, in Preferences ›
          Accounts first. Plays are held back for the accounts that are linked.
        </p>`;
      }
      if (!entries.length) {
        return html`<p class="message small muted">
          Nothing saved. Plays held back from
          ${SERVICES.filter(service => isLinked(host, service))
            .map(service => NAMES[service])
            .join(' or ')}
          show here until you send them.
        </p>`;
      }
      return html`
        <div class="actions">
          ${SERVICES.map(service => this.renderService(service, counts[service]))}
          ${
            sendable.length > 1
              ? html`<button
                  class="btn btn-secondary"
                  ?disabled=${this.busy}
                  @click=${() => this.send(sendable)}
                >
                  Send all
                </button>`
              : nothing
          }
        </div>
        ${
          this.busy
            ? html`<p class="message" role="status">Sending…</p>`
            : this.message
              ? html`<p class="message" role="status">${this.message}</p>`
              : nothing
        }
        ${SERVICES.map(service => this.renderOld(service))}
        <ul class="boxed-list" aria-label="Saved plays">
          ${entries.slice(0, SHOWN).map(
            entry =>
              html`<li class="row">
                <span class="row-text">
                  <span class="row-title">${entry.track}</span>
                  <span class="row-subtitle"
                    >${entry.artist} · ${this.time(entry.scrobbledAt)}</span
                  >
                </span>
                <span class="row-suffix">
                  ${entry.pending.map(
                    service => html`<span class="tag">${NAMES[service]}</span>`,
                  )}
                  <button
                    class="btn btn-transparent remove"
                    aria-label="Remove ${entry.track}"
                    title="Remove"
                    ?disabled=${this.busy}
                    @click=${() => store.remove(entry.id)}
                  >
                    ✕
                  </button>
                </span>
              </li>`,
          )}
        </ul>
        ${
          entries.length > SHOWN
            ? html`<p class="message small muted">
                And ${entries.length - SHOWN} older.
              </p>`
            : nothing
        }
        <div class="actions">
          ${SERVICES.filter(service => counts[service]).map(
            service =>
              html`<button
                class="btn btn-destructive"
                ?disabled=${this.busy}
                @click=${() => this.clear(service)}
              >
                Clear ${NAMES[service]} list
              </button>`,
          )}
          ${
            SERVICES.filter(service => counts[service]).length > 1
              ? html`<button
                  class="btn btn-destructive"
                  ?disabled=${this.busy}
                  @click=${() => this.clear()}
                >
                  Clear all
                </button>`
              : nothing
          }
        </div>
      `;
    }
  }
  customElements.define('manual-scrobbling-saved', SavedScrobbles);
}
