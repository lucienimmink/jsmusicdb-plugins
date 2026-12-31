/**
 * The Listening history page, at /plugins/history in the app's Plugins view:
 * what was played last week, month, year or ever. The period is in the
 * address (/plugins/history/month); without one, the period from the
 * settings. Each view shows its kept answer at once and fetches a newer one
 * when it is more than an hour old.
 */
import { serviceArt } from './art.js';
import {
  change,
  formats,
  isPeriod,
  periodOf,
  PERIODS,
  SOURCE_NAME,
} from './model.js';
import { Resource } from './resource.js';
import { pageStyles } from './styles.js';

/** Labels of a timeline's bars, short under the bar and long for its name. */
const DAY_NAME = { weekday: 'long', day: 'numeric', month: 'long' };
const BAR_LABELS = {
  week: [{ weekday: 'short' }, DAY_NAME],
  month: [{ day: 'numeric' }, DAY_NAME],
  year: [{ month: 'short' }, { month: 'long', year: 'numeric' }],
  all: [{ year: 'numeric' }, { year: 'numeric' }],
};

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

const RANKINGS = [
  { id: 'artists', title: 'Top artists' },
  { id: 'albums', title: 'Top albums' },
  { id: 'tracks', title: 'Top tracks' },
];

/** The plugin's host and data; set again each time the plugin starts. */
let current;

export function define(host, data) {
  current = { host, data };
  if (customElements.get('history-page')) return;
  const { LitElement, html, css, nothing } = host.lit;
  const { locale, number, percent, plural } = formats(host.language);
  const DATE = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const WEEKDAYS = Array.from({ length: 7 }, (_, day) => {
    // 1 January 2024 was a Monday
    const date = new Date(2024, 0, 1 + day);
    return {
      short: date.toLocaleDateString(locale, { weekday: 'short' }),
      long: date.toLocaleDateString(locale, { weekday: 'long' }),
    };
  });

  class HistoryPage extends LitElement {
    static properties = {
      /** From the address: `{ period }`. The app sets it. */
      params: { attribute: false },
      /** The linked accounts; undefined until they are known. */
      _sources: { state: true },
      /** What is in the collection; undefined until that is known. */
      _found: { state: true },
    };
    static styles = [
      host.styles.container,
      host.styles.headers,
      host.styles.smallMuted,
      host.styles.pageTitle,
      host.styles.buttons,
      host.styles.statusPage,
      host.styles.tag,
      host.styles.toggleGroup,
      pageStyles(css),
    ];

    constructor() {
      super();
      this.params = {};
      this._sources = undefined;
      this._found = undefined;
      this.overview = new Resource(this, 'overview');
      this.timeline = new Resource(this, 'timeline');
      this.clock = new Resource(this, 'clock');
      /** What the views were last loaded for. */
      this._loadedFor = '';
      /** The overview that was last looked up in the collection. */
      this._lookedUp = undefined;
    }

    connectedCallback() {
      super.connectedCallback();
      this._listening = new AbortController();
      const { host } = current;
      const signal = AbortSignal.any([this._listening.signal, host.signal]);
      host.settings.on(
        'change',
        ({ key }) => {
          if (key === 'ownNames') this._lookedUp = undefined;
          this.requestUpdate();
        },
        { signal },
      );
      host.on(
        'account-change',
        ({ account }) => {
          if (account !== 'mp3stream') void this._loadSources();
        },
        { signal },
      );
      host.on(
        'library-refresh',
        () => {
          this._lookedUp = undefined;
          this.requestUpdate();
        },
        { signal },
      );
      void this._loadSources();
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._listening?.abort();
      // views are loaded again when the page comes back
      this._loadedFor = '';
    }

    get _period() {
      const period = this.params?.period;
      return isPeriod(period)
        ? period
        : periodOf(current.host.settings.get('period'));
    }
    get _source() {
      return this._sources && current.data.pick(this._sources);
    }
    get _onlyOwned() {
      return current.host.settings.get('onlyOwned') === true;
    }

    willUpdate() {
      if (!this._sources) return;
      const source = this._source;
      const key = `${source?.kind}:${source?.user}:${this._period}`;
      if (key !== this._loadedFor) {
        this._loadedFor = key;
        this._loadViews();
      }
      if (this.overview.value !== this._lookedUp) void this._lookUp();
    }

    _loadViews(force = false) {
      const { data } = current;
      if (force) data.forget();
      for (const view of [this.overview, this.timeline, this.clock]) {
        void view.load(data, this._source, this._period, force);
      }
    }

    async _loadSources() {
      this._sources = await current.data.sources();
    }

    /** Finds the overview in the collection, for its links and art. */
    async _lookUp() {
      const history = this.overview.value;
      this._lookedUp = history;
      this._found = undefined;
      if (!history) return;
      let found = new Map();
      try {
        found = await current.data.find(history, this._source);
      } catch (error) {
        // without the collection, nothing links to it
        console.warn('Listening history: no collection to look in', error);
      }
      if (this._lookedUp === history) this._found = found;
    }

    _chooseSource(kind) {
      void current.host.settings.set('source', SOURCE_NAME[kind]);
    }

    /** The item's page in the collection, or undefined when not there. */
    _collectionPath(item) {
      return this._found?.get(item)?.path;
    }

    /** The item's name and artist, as the collection has the artist. */
    _names(item) {
      const { name = item.name, artist = item.artist } =
        this._found?.get(item) ?? {};
      return { name, artist };
    }

    /* Nothing until it was looked up, so no art is asked for twice. */
    _art(ranking, item) {
      if (!this._found) return { artist: '' };
      return this._found.get(item)?.art ?? serviceArt(ranking, item);
    }

    /* ---------------------------------------------------------- Controls */

    _renderPeriods() {
      const { host } = current;
      return html`<nav class="toggle-group" aria-label="Period">
        ${PERIODS.map(
          ({ id, label }) =>
            html`<a
              href=${`/plugins/${host.plugin.id}/${id}`}
              aria-current=${id === this._period ? 'page' : nothing}
              >${label}</a
            >`,
        )}
      </nav>`;
    }

    /** Only when both accounts are linked: which one to read. */
    _renderSources() {
      const sources = this._sources ?? [];
      if (sources.length < 2) return nothing;
      const chosen = this._source?.kind;
      return html`<div
        class="toggle-group small"
        role="group"
        aria-label="Source"
      >
        ${sources.map(
          ({ kind }) =>
            html`<button
              aria-pressed=${kind === chosen ? 'true' : 'false'}
              @click=${() => this._chooseSource(kind)}
            >
              ${SOURCE_NAME[kind]}
            </button>`,
        )}
      </div>`;
    }

    _renderRange() {
      const source = this._source;
      if (!source) return nothing;
      const { from, to } = this.overview.value ?? {};
      const range =
        from !== undefined && to !== undefined
          ? DATE.formatRange(new Date(from * 1000), new Date(to * 1000))
          : undefined;
      const single = (this._sources?.length ?? 0) < 2;
      return html`<p class="range small muted">
        ${range ?? nothing}
        ${single ? html`${range ? ' · ' : ''}From ${SOURCE_NAME[source.kind]}` : nothing}
      </p>`;
    }

    /** The message for a view that could not be loaded, with Try again. */
    _renderFailed(what) {
      return html`<div class="failed muted">
        <p>${what} could not be loaded.</p>
        <button class="btn btn-secondary" @click=${() => this._loadViews(true)}>
          Try again
        </button>
      </div>`;
    }

    _renderOutdated(resource) {
      return resource.outdated
        ? html`<p class="note small muted" role="status">
            Could not update; this may be out of date.
          </p>`
        : nothing;
    }

    /* ---------------------------------------------------------- Overview */

    _renderOverview(data) {
      const { previous } = PERIODS.find(({ id }) => id === this._period);
      const scrobbleChange = previous
        ? change(data.scrobbles, data.previousScrobbles)
        : undefined;
      const stats = [
        {
          label: 'Scrobbles',
          value: data.scrobbles,
          note:
            scrobbleChange !== undefined
              ? `${percent(scrobbleChange)} on ${previous}`
              : undefined,
          trend: Math.sign(scrobbleChange ?? 0),
        },
        { label: 'Artists', value: data.artistCount },
        { label: 'Tracks', value: data.trackCount },
      ].filter(({ value }) => value !== undefined);
      if (!stats.length) return nothing;
      return html`<dl class="overview">
        ${stats.map(
          ({ label, value, note, trend }) =>
            html`<div>
              <dt class="small muted">${label}</dt>
              <dd>
                ${number(value ?? 0)}
                ${
                  note
                    ? html`<span
                        class="change small ${trend > 0 ? 'up' : trend < 0 ? 'down' : ''}"
                        >${note}</span
                      >`
                    : nothing
                }
              </dd>
            </div>`,
        )}
      </dl>`;
    }

    /** The top artist, album and track, with their art. */
    _renderHighlights(data) {
      const tops = [
        { label: 'Top artist', ranking: 'artists', item: data.artists[0] },
        { label: 'Top album', ranking: 'albums', item: data.albums[0] },
        { label: 'Top track', ranking: 'tracks', item: data.tracks[0] },
      ];
      const shown = tops.filter(({ item }) => item);
      if (!shown.length) return nothing;
      return html`<ul class="highlights">
        ${shown.map(({ label, ranking, item }) => {
          const path = this._collectionPath(item);
          const { name, artist } = this._names(item);
          const content = html`${this._renderArt(ranking, item, 96)}
            <span class="text">
              <span class="small muted">${label}</span>
              <span class="name">${name}</span>
              ${
                artist
                  ? html`<span class="small muted">${artist}</span>`
                  : nothing
              }
              <span class="tag plays muted"
                >${plural(item.plays, 'play', 'plays')}</span
              >
            </span>`;
          return html`<li>
            ${
              path
                ? html`<a href=${path}>${content}</a>`
                : html`<span class="item">${content}</span>`
            }
          </li>`;
        })}
      </ul>`;
    }

    /* ---------------------------------------------------------- Timeline */

    _barLabels(bucket, utc = false) {
      const [short, long] = BAR_LABELS[this._period];
      const options = utc ? { timeZone: 'UTC' } : {};
      const date = new Date(bucket.from * 1000);
      return {
        short: new Intl.DateTimeFormat(locale, { ...short, ...options }).format(
          date,
        ),
        long: new Intl.DateTimeFormat(locale, { ...long, ...options }).format(
          date,
        ),
      };
    }

    _renderTimeline() {
      const { value, error } = this.timeline;
      let body;
      if (error && !value) body = this._renderFailed('The timeline');
      else if (!value) body = nothing;
      else if (!value.buckets.some(bucket => bucket.count)) {
        body = html`<p class="empty muted">No scrobbles in this period.</p>`;
      } else body = this._renderBars(value);
      return html`<section class="view" aria-labelledby="timeline-title">
        <h2 class="header" id="timeline-title">Timeline</h2>
        ${this._renderOutdated(this.timeline)} ${body}
      </section>`;
    }

    /* The count of a bar shows above it on hover; screen readers read the
       same in words. */
    _renderBars(timeline) {
      const most = Math.max(...timeline.buckets.map(bucket => bucket.count));
      const count = timeline.buckets.length;
      return html`<div class="card">
        <ol
          class="bars ${count > 14 ? 'dense' : ''}"
          style="--bars: ${count}"
          aria-label="Scrobbles per ${timeline.unit}"
        >
          ${timeline.buckets.map(bucket => {
            const labels = this._barLabels(bucket, timeline.utc);
            return html`<li style="--share: ${most ? bucket.count / most : 0}">
              <span class="bar"
                ><span class="count" aria-hidden="true"
                  >${number(bucket.count)}</span
                ></span
              >
              <span class="label" aria-hidden="true">${labels.short}</span>
              <span class="sr-only"
                >${labels.long}:
                ${plural(bucket.count, 'scrobble', 'scrobbles')}</span
              >
            </li>`;
          })}
        </ol>
      </div>`;
    }

    /* ---------------------------------------------------- Listening clock */

    _renderClock() {
      const { value, error } = this.clock;
      let body;
      if (error && !value) body = this._renderFailed('The listening clock');
      else if (!value) body = nothing;
      else if (value.unsupported) {
        body = html`<p class="empty muted">
          From Last.fm, the listening clock is for a week or a month.
        </p>`;
      } else if (value.empty) {
        body = html`<p class="empty muted">No scrobbles in this period.</p>`;
      } else body = this._renderClockTable(value.counts, value.partial);
      return html`<section class="view" aria-labelledby="clock-title">
        <h2 class="header" id="clock-title">Listening clock</h2>
        ${this._renderOutdated(this.clock)} ${body}
      </section>`;
    }

    /* A table, so screen readers read the same numbers; CSS colours each
       cell by its share of the busiest hour, and shows its weekday, hour and
       count above it on hover, as the timeline's bars do. */
    _renderClockTable(counts, partial) {
      const most = Math.max(...counts.flat());
      return html`<div class="card clock-card">
          <table class="clock">
            <caption class="sr-only">
              Scrobbles per weekday and hour
            </caption>
            <thead>
              <tr>
                <td></td>
                ${HOURS.map(
                  hour =>
                    html`<th scope="col" class=${hour % 6 ? 'quiet' : ''}>
                      ${hour}
                    </th>`,
                )}
              </tr>
            </thead>
            <tbody>
              ${counts.map(
                (hours, day) =>
                  html`<tr>
                    <th scope="row">
                      <abbr title=${WEEKDAYS[day].long}
                        >${WEEKDAYS[day].short}</abbr
                      >
                    </th>
                    ${hours.map(
                      (count, hour) =>
                        html`<td style="--share: ${most ? count / most : 0}">
                          <span class="sr-only">${count}</span>
                          <span class="tip" aria-hidden="true"
                            >${WEEKDAYS[day].short} ${hour}:00 ·
                            ${number(count)}</span
                          >
                        </td>`,
                    )}
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>
        ${
          partial
            ? html`<p class="note small muted">
                From your latest 2,000 scrobbles in this period.
              </p>`
            : nothing
        }`;
    }

    /* ---------------------------------------------------------- Rankings */

    /* In the collection, the art its own pages show; otherwise found from
       the service's names. */
    _renderArt(ranking, item, dimension = 50) {
      const { artist, album, mbid } = this._art(ranking, item);
      return html`<album-art
        artist=${artist}
        album=${album ?? ''}
        mbid=${mbid ?? ''}
        dimension=${dimension}
        static
      ></album-art>`;
    }

    _renderRow(ranking, item, rank, most, path) {
      const { name, artist } = this._names(item);
      const content = html`<span class="rank" aria-hidden="true">${rank}</span>
        ${this._renderArt(ranking, item)}
        <span class="text">
          <span class="name">${name}</span>
          ${artist ? html`<span class="small muted">${artist}</span>` : nothing}
        </span>
        <span class="tag plays muted"
          >${plural(item.plays, 'play', 'plays')}</span
        >`;
      return html`<li
        class=${path ? 'owned' : 'missing'}
        style="--share: ${most ? item.plays / most : 0}"
      >
        ${
          path
            ? html`<a href=${path}>${content}</a>`
            : html`<span class="item" title="Not in your collection"
                >${content}</span
              >`
        }
      </li>`;
    }

    _renderRanking(ranking, title, items) {
      const rows = items
        .map(item => ({ item, path: this._collectionPath(item) }))
        .filter(({ path }) => !this._onlyOwned || !this._found || path);
      const id = `ranking-${ranking}`;
      if (!rows.length) {
        return html`<section class="ranking" aria-labelledby=${id}>
          <h2 class="header" id=${id}>${title}</h2>
          <p class="empty muted">
            ${
              this._onlyOwned
                ? 'Nothing from your collection in this period.'
                : 'Nothing in this period.'
            }
          </p>
        </section>`;
      }
      const most = Math.max(...rows.map(({ item }) => item.plays));
      return html`<section class="ranking" aria-labelledby=${id}>
        <h2 class="header" id=${id}>${title}</h2>
        <ol class="boxed-list">
          ${rows.map(({ item, path }, index) =>
            this._renderRow(ranking, item, index + 1, most, path),
          )}
        </ol>
        ${
          rows.length > 10
            ? html`<label class="more btn btn-secondary">
                <input type="checkbox" />
                <span class="show">Show more</span>
                <span class="hide">Show less</span>
              </label>`
            : nothing
        }
      </section>`;
    }

    /* -------------------------------------------------------------- Page */

    /** One spinner for the page (AdwSpinner), until every view has an answer
     or has failed; an update in the background shows none. */
    get _pending() {
      return [this.overview, this.timeline, this.clock].some(
        view => view.value === undefined && !view.error,
      );
    }

    /* As the playlists page: an AdwStatusPage with a spinner. */
    _renderLoading() {
      return html`<div class="status-page">
        <div class="status-icon">
          <loading-indicator
            label="Loading listening history"
          ></loading-indicator>
        </div>
        <h3 class="status-title">Loading listening history</h3>
        <p class="status-description">Gathering your scrobbles</p>
      </div>`;
    }

    _renderBody() {
      if (!this._sources) return this._renderLoading();
      if (!this._sources.length) {
        return html`<p class="empty muted">
          Link Last.fm or ListenBrainz in Preferences › Accounts to see what you
          listened to.
        </p>`;
      }
      if (this._pending) return this._renderLoading();
      const data = this.overview.value;
      if (this.overview.error && !data) {
        return this._renderFailed('Your listening history');
      }
      if (!data) return this._renderLoading();
      if (data.empty) {
        return html`<p class="empty muted">
          ListenBrainz has no statistics for this period yet. It works them out
          once a day.
        </p>`;
      }
      if (!data.artists.length && !data.tracks.length) {
        return html`<p class="empty muted">
          Nothing was scrobbled in this period.
        </p>`;
      }
      return html`${this._renderOutdated(this.overview)}
        <section class="view" aria-label="Overview">
          ${this._renderOverview(data)} ${this._renderHighlights(data)}
        </section>
        <div class="charts">
          ${this._renderTimeline()} ${this._renderClock()}
        </div>
        <div class="rankings">
          ${RANKINGS.map(({ id, title }) =>
            this._renderRanking(id, title, data[id]),
          )}
        </div>`;
    }

    render() {
      return html`<div class="container history">
        <h2 class="page-title">Listening history</h2>
        <div class="controls">
          ${this._renderPeriods()} ${this._renderSources()}
        </div>
        ${this._renderRange()} ${this._renderBody()}
      </div>`;
    }
  }
  customElements.define('history-page', HistoryPage);
}
