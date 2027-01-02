/** The list on the home page. CSS moves the rows that come and go. */
import { createRows, isListenOf } from './listens.js';

/** The plugin's host and feed; set again each time the plugin starts. */
let current;

function define(host, feed) {
  current = { host, feed };
  if (customElements.get('recently-listened-list')) return;
  const { LitElement, html, css, nothing, ifDefined, repeat } = host.lit;

  const HEART = html`<svg class="heart" viewBox="0 0 24 24" role="img">
    <title>Loved</title>
    <path
      d="M20.3 5.7a5 5 0 0 0-7.1 0L12 6.9l-1.2-1.2a5 5 0 0 0-7.1 7.1l1.2 1.2L12 21l7.1-7 1.2-1.2a5 5 0 0 0 0-7.1Z"
    />
  </svg>`;

  class RecentlyListened extends LitElement {
    static styles = [
      host.styles.boxedList,
      host.styles.toggleGroup,
      host.styles.smallMuted,
      css`
        :host {
          display: block;
        }
        .toggle-group {
          width: fit-content;
          max-width: 100%;
          overflow-x: auto;
          margin-block-end: 0.75rem;
        }
        .boxed-list {
          list-style: none;
          transition:
            opacity var(--motion-fast) var(--fade-easing),
            var(--colour-transition);
          &[aria-busy='true'] {
            opacity: var(--dim-opacity);
          }
        }
        .row {
          /* A row opens to its height as it fades in, and closes as it leaves:
             the others move along. A skin says how (--row-*). */
          interpolate-size: allow-keywords;
          min-height: 64px;
          transform-origin: top;
          transition:
            opacity var(--row-motion) var(--fade-easing),
            block-size var(--row-motion) var(--row-easing),
            min-height var(--row-motion) var(--row-easing),
            padding var(--row-motion) var(--row-easing),
            border-width var(--row-motion) var(--row-easing),
            translate var(--row-motion) var(--row-easing),
            scale var(--row-motion) var(--row-easing),
            display var(--row-motion) allow-discrete;
          &[hidden] {
            display: none;
            overflow: clip;
            block-size: 0;
            min-height: 0;
            padding-block: 0;
            border-width: 0;
            opacity: 0;
            translate: 0 var(--row-shift);
            scale: var(--row-scale);
          }
        }
        .live .row {
          @starting-style {
            block-size: 0;
            min-height: 0;
            padding-block: 0;
            border-width: 0;
            opacity: 0;
            translate: 0 var(--row-shift);
            scale: var(--row-scale);
          }
        }
        album-art {
          flex: none;
          width: 48px;
          height: 48px;
          border-radius: var(--radius-small);
          overflow: hidden;
        }
        /* the name is cut short, the heart after it never is */
        .row-title {
          display: flex;
          align-items: center;
          min-width: 0;
        }
        .name,
        .row-subtitle {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }
        .heart {
          flex: none;
          width: 0.875rem;
          height: 0.875rem;
          margin-inline-start: 0.375rem;
          fill: var(--loved-track-color);
        }
        .time {
          flex: none;
          display: grid;
          justify-items: end;
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
          > * {
            transition: opacity var(--row-motion) var(--fade-easing);
          }
          .small::first-letter {
            text-transform: uppercase;
          }
        }
        .playing {
          color: var(--primary);
        }
        /* "Playing" makes way for the time it was */
        .live .time > * {
          @starting-style {
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .row,
          .time > * {
            transition: none;
          }
        }
      `,
    ];

    constructor() {
      super();
      this.rows = createRows();
      /** Whether the last render had rows: then only what changes moves. */
      this.live = false;
      /** What shows, and the service it is of. */
      this.listens = [];
      this.service = undefined;
    }

    /** The track that plays or is paused; one that stopped is neither. */
    get playing() {
      const { player } = current.host;
      return player.state === 'stopped' ? undefined : player.currentTrack();
    }

    renderSources() {
      const { feed } = current;
      const sources = feed.sources();
      if (sources.length < 2) return nothing;
      return html`<div class="toggle-group" role="group" aria-label="Service">
        ${sources.map(
          ({ id, name }) =>
            html`<button
              aria-pressed=${id === feed.service ? 'true' : 'false'}
              @click=${() => void feed.choose(id)}
            >
              ${name}
            </button>`,
        )}
      </div>`;
    }

    renderTime({ now, listen }) {
      const { language, player } = current.host;
      if (now) {
        return html`<span class="playing"
            >${player.state === 'paused' ? 'Paused' : 'Playing'}</span
          ><span class="small muted">right now</span>`;
      }
      const at = new Date(listen.listenedAt * 1000);
      const midnight = date =>
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
      // the clock of the service can be ahead
      const days = Math.max(
        Math.round((midnight(new Date()) - midnight(at)) / 86_400_000),
        0,
      );
      const time = new Intl.DateTimeFormat(language, { timeStyle: 'short' });
      const day = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
      return html`<span>${time.format(at)}</span>${
          days
            ? html`<span class="small muted">${day.format(-days, 'day')}</span>`
            : nothing
        }`;
    }

    renderRow(row) {
      const { now, listen, leaving } = row;
      const { artist, title, album, mbid } = now ?? listen;
      return html`<li class="row" ?hidden=${leaving}>
        <album-art
          artist=${now?.albumArtist || artist}
          album=${ifDefined(album || undefined)}
          mbid=${mbid ?? ''}
          dimension="48"
          static
        ></album-art>
        <span class="row-text">
          <span class="row-title"
            ><span class="name">${artist} • ${title}</span>${
              listen?.loved ? HEART : nothing
            }</span
          >
          <span class="row-subtitle">${album}</span>
        </span>
        <span class="time">${this.renderTime(row)}</span>
      </li>`;
    }

    render() {
      const { host, feed } = current;
      const now = this.playing;
      const ready = !!feed.listens || feed.failed;
      // until another service is read, what shows is of the last one
      if (ready && this.service !== feed.service) {
        this.service = feed.service;
        this.rows.clear();
        this.live = false;
      }
      if (ready) this.listens = feed.listens ?? [];
      const listens = this.listens
        // what plays has its own row, also once it counted
        .filter(listen => !now || !isListenOf(now, listen))
        .slice(0, host.settings.get('count'));
      const rows = this.rows.update(now, listens);
      const live = this.live;
      this.live = listens.length > 0;
      return html`${this.renderSources()}${
        rows.length
          ? html`<ol
              class="boxed-list ${live ? 'live' : ''}"
              aria-busy=${ready ? 'false' : 'true'}
            >
              ${repeat(
                rows,
                ({ id }) => id,
                row => this.renderRow(row),
              )}
            </ol>`
          : html`<p class="small muted">
              ${
                feed.failed
                  ? 'The service does not answer. It is asked again in a minute.'
                  : 'Nothing listened to yet.'
              }
            </p>`
      }`;
    }
  }
  customElements.define('recently-listened-list', RecentlyListened);
}

/**
 * Draws the panel until `signal` aborts. Without a service that tells what was
 * played the container is left empty: the app then hides the panel.
 */
export async function renderPanel(host, feed, container, signal) {
  define(host, feed);
  const list = document.createElement('recently-listened-list');
  const update = () => {
    // once it shows it stays, while another service is read
    const has = feed.listens || feed.failed || list.parentNode;
    const shows = !!feed.service && !!has;
    if (shows !== (list.parentNode === container)) {
      container.replaceChildren(...(shows ? [list] : []));
    }
    if (shows) list.requestUpdate();
  };
  for (const type of ['track-change', 'playback-state']) {
    host.player.on(type, update, { signal });
  }
  host.settings.on('change', update, { signal });
  await feed.watch(update, signal);
  update();
}
