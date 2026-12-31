/**
 * This week on the home page: the top artist and album, and the number of
 * scrobbles with the change from last week. Each opens the page at the week.
 * Blurred cards hold its place while it loads.
 */
import { serviceArt } from './art.js';
import { change, formats } from './model.js';
import { panelStyles } from './styles.js';

function define(host) {
  if (customElements.get('history-week')) return;
  const { LitElement, html, css, nothing, svg } = host.lit;
  const { number, percent, plural } = formats(host.language);

  // as <album-art> draws an artist and an album without art
  const placeholder = shape =>
    html`<svg class="placeholder" viewBox="0 0 128 128">
      <g transform="translate(32 32) scale(0.5)">${shape}</g>
    </svg>`;
  const ARTIST = placeholder(
    svg`<circle cx="48" cy="43" r="15" /><circle cx="88" cy="47" r="12" /><path d="M16 105a32 32 0 0 1 64 0m-1-24a25 25 0 0 1 41 19" />`,
  );
  const ALBUM = placeholder(
    svg`<circle cx="64" cy="64" r="47" /><circle cx="64" cy="64" r="25" /><circle cx="64" cy="64" r="5" /><path d="M37 33a38 38 0 0 1 46-8M91 96a38 38 0 0 1-18 10" />`,
  );

  class HistoryWeek extends LitElement {
    static properties = {
      /** The week's overview; until it is there, the cards are blurred. */
      history: { attribute: false },
      /** What of it is in the collection: a Map, as data.find() gives. */
      found: { attribute: false },
      /** The address of the page at the week. */
      href: {},
    };
    static styles = [host.styles.smallMuted, panelStyles(css)];

    renderCard(ranking, item, label, plays) {
      const art = !this.found
        ? { artist: '' }
        : (this.found.get(item)?.art ?? serviceArt(ranking, item));
      return html`<li>
        <a href=${this.href}>
          <album-art
            artist=${art.artist}
            album=${art.album ?? ''}
            mbid=${art.mbid ?? ''}
            dimension="70"
            static
          ></album-art>
          <span class="text">
            <span class="small muted">${label}</span>
            <span class="name"
              >${this.found?.get(item)?.name ?? item.name}</span
            >
            <span class="small muted">${plays}</span>
          </span>
        </a>
      </li>`;
    }

    /** The number of scrobbles, with the change from last week. */
    renderTotal({ scrobbles = 0, previousScrobbles }) {
      const difference = change(scrobbles, previousScrobbles);
      return html`<li class="total">
        <span class="count"
          ><strong>${number(scrobbles)}</strong>
          <span class="small muted"
            >${scrobbles === 1 ? 'scrobble' : 'scrobbles'}${
              difference !== undefined
                ? html`<br />${percent(difference)} on last week`
                : nothing
            }</span
          ></span
        >
      </li>`;
    }

    /** The cards with made-up text, as high as the real ones. */
    renderLoading() {
      const card = (art, label) =>
        html`<li>
          <a>
            ${art}
            <span class="text">
              <span class="small muted">${label}</span>
              <span class="name">Name</span>
              <span class="small muted">0 scrobbles</span>
            </span>
          </a>
        </li>`;
      return html`<ul class="cards loading" aria-hidden="true">
        ${card(ARTIST, 'Top artist')} ${card(ALBUM, 'Top album')}
        ${this.renderTotal({ scrobbles: 0, previousScrobbles: 1 })}
      </ul>`;
    }

    render() {
      const { history } = this;
      if (!history) return this.renderLoading();
      const [artist] = history.artists;
      const [album] = history.albums;
      return html`<ul class="cards" aria-label="This week">
        ${this.renderCard(
          'artists',
          artist,
          'Top artist',
          plural(artist.plays, 'scrobble', 'scrobbles'),
        )}
        ${
          album
            ? this.renderCard(
                'albums',
                album,
                'Top album',
                `${this.found?.get(album)?.artist ?? album.artist} · ${plural(album.plays, 'play', 'plays')}`,
              )
            : nothing
        }
        ${this.renderTotal(history)}
      </ul>`;
    }
  }
  customElements.define('history-week', HistoryWeek);
}

/**
 * Draws the panel and keeps it up to date until `signal` aborts. Without a
 * week to show, the container is left empty: the app then hides the panel.
 */
export function renderWeek(host, data, container, signal) {
  define(host);
  let request = 0;

  const update = async () => {
    const current = ++request;
    const stale = () => signal.aborted || current !== request;
    let week = container.querySelector('history-week');
    if (!week) {
      week = document.createElement('history-week');
      week.href = `/plugins/${host.plugin.id}/week`;
      container.replaceChildren(week);
    }
    let history;
    try {
      history = await data.week();
    } catch (error) {
      console.error('Unable to load this week:', error);
    }
    if (stale()) return;
    if (!history?.artists.length) {
      container.replaceChildren();
      return;
    }
    week.history = history;
    week.found = undefined;
    const found = await data
      .sources()
      .then(sources => data.find(history, data.pick(sources)))
      .catch(() => new Map());
    if (!stale()) week.found = found;
  };

  host.on('account-change', () => void update(), { signal });
  host.settings.on(
    'change',
    ({ key }) => ['source', 'ownNames'].includes(key) && void update(),
    { signal },
  );
  void update();
}
