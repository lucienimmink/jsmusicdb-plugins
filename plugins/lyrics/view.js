/**
 * The lyrics of the playing track, over the art on Now playing. Timed lyrics
 * follow the music: the clock says which line is current, and the script only
 * marks that line and scrolls it to the middle. The rest is CSS.
 */
import { createCache } from './cache.js';
import { Clock } from './clock.js';
import { parseLrc } from './lrc.js';
import { findLyrics } from './lrclib.js';
import { viewStyles } from './styles.js';

/** How long scrolling by hand stops the following, in ms. */
export const BY_HAND = 5000;
/**
 * How long, in ms, the lines take from one to the next: the scroll, and the
 * size and fade in the CSS, which gets it as --move.
 */
export const MOVE = 200;

/** Eases in and out, as the CSS's `ease-in-out` does, near enough. */
const ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Defines the element and returns its name. The name carries the version, so
 * an update shows its new view without a reload.
 */
export function define(host) {
  const name = `lyrics-view-${host.plugin.version
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')}`;
  if (customElements.get(name)) return name;
  const { LitElement, html, css, nothing } = host.lit;

  class LyricsView extends LitElement {
    static properties = {
      /** `loading`, `found`, `none`, `failed`, or undefined without a track. */
      _state: { state: true },
      _lyrics: { state: true },
      _index: { state: true },
      _playing: { state: true },
    };
    static styles = [host.styles.buttons, viewStyles(css)];

    /** The plugin's host: set before the element is added. */
    host = undefined;

    constructor() {
      super();
      /** Whether the panel is as large as the art, for lyrics. */
      this._full = false;
      this._reset();
    }

    _reset() {
      this._state = undefined;
      this._lyrics = undefined;
      this._lines = undefined;
      this._index = -1;
      this._elapsed = 0;
      /** The line last scrolled to; undefined to go there at once. */
      this._scrolledTo = undefined;
    }

    connectedCallback() {
      super.connectedCallback();
      const { host } = this;
      // the mini player shows it in a window of its own, and the app's own
      // window stands still while it is hidden
      this._view = this.ownerDocument.defaultView;
      this._listening = new AbortController();
      const signal = AbortSignal.any([this._listening.signal, host.signal]);
      this._cache = createCache(host.storage);
      this._clock = new Clock(
        host,
        (index, elapsed) => {
          this._index = index;
          this._elapsed = elapsed;
          this.requestUpdate();
        },
        signal,
        this._view,
      );
      this._playing = host.player.state === 'playing';
      host.player.on(
        'playback-state',
        ({ state }) => (this._playing = state === 'playing'),
        { signal },
      );
      host.player.on('track-change', ({ track }) => void this._load(track), {
        signal,
      });
      host.settings.on(
        'change',
        ({ key }) => {
          if (key === 'karaoke') this._follow();
          this._scrolledTo = undefined;
          this.requestUpdate();
        },
        { signal },
      );
      this._resize = new this._view.ResizeObserver(() => {
        this._scrolledTo = undefined;
        this._center();
      });
      this._resize.observe(this);
      void this._load(host.player.currentTrack());
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._listening.abort();
      this._loading?.abort();
      this._resize.disconnect();
      this._stopScroll();
      clearTimeout(this._byHand);
      this._byHand = undefined;
    }

    async _load(track) {
      this._loading?.abort();
      const { signal } = (this._loading = new AbortController());
      this._track = track;
      this._reset();
      this._follow();
      clearTimeout(this._byHand);
      this._byHand = undefined;
      if (!track?.title || !track.artist) {
        if (track) this._state = 'none';
        return;
      }
      this._state = 'loading';
      try {
        const kept = await this._cache.read(track);
        if (signal.aborted) return;
        const lyrics = kept ? kept.lyrics : await findLyrics(track, signal);
        if (!kept) void this._cache.write(track, lyrics);
        if (signal.aborted) return;
        this._lyrics = lyrics;
        this._lines = lyrics?.synced ? parseLrc(lyrics.synced) : undefined;
        this._state =
          lyrics?.plain || lyrics?.instrumental || this._lines
            ? 'found'
            : 'none';
        this._follow();
      } catch (error) {
        if (signal.aborted) return;
        console.warn('Lyrics: unable to look them up', error);
        this._state = 'failed';
      }
    }

    get _karaoke() {
      return !!this._lines && this.host.settings.get('karaoke') !== false;
    }

    _follow() {
      this._clock.set(this._karaoke ? this._lines : []);
    }

    /** Scrolls the current line to the middle, unless it is there. */
    _center() {
      if (!this._karaoke || this._byHand || this._scrolledTo === this._index) {
        return;
      }
      const scroller = this.renderRoot.querySelector('.scroller');
      if (!scroller) return;
      const line = scroller.querySelector('[aria-current]');
      const top = line
        ? line.offsetTop - (scroller.clientHeight - line.offsetHeight) / 2
        : 0;
      // at once for a new track or size, else in step with the CSS
      const atOnce =
        this._scrolledTo === undefined ||
        this._view.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this._scrolledTo = this._index;
      this._scroll(scroller, top, atOnce);
    }

    /**
     * Scrolls to `top`, by frames rather than with `behavior: 'smooth'`, whose
     * pace is the browser's: the line then grows as fast as it moves. Not
     * scrollIntoView(): that would move the page around it too.
     */
    _scroll(scroller, top, atOnce) {
      this._stopScroll();
      const from = scroller.scrollTop;
      if (atOnce || Math.abs(top - from) < 1) {
        scroller.scrollTo({ top, behavior: 'instant' });
        return;
      }
      const start = this._view.performance.now();
      const step = now => {
        const t = Math.min(1, Math.max(0, (now - start) / MOVE));
        scroller.scrollTo({
          top: from + (top - from) * ease(t),
          behavior: 'instant',
        });
        this._frame =
          t < 1 ? this._view.requestAnimationFrame(step) : undefined;
      };
      this._frame = this._view.requestAnimationFrame(step);
    }

    _stopScroll() {
      this._view.cancelAnimationFrame(this._frame);
      this._frame = undefined;
    }

    updated() {
      // without lyrics the app keeps its panel as small as the message
      if (this._state === 'loading') {
        // after another track's lyrics the panel stays as it is, with its
        // background, so the art does not flash through in between
        if (!this._full) this.dataset.message = 'loading';
      } else if (this._state !== 'found' || this._lyrics.instrumental) {
        this._full = false;
        this.dataset.message = '';
      } else {
        this._full = true;
        delete this.dataset.message;
      }
      this._center();
    }

    /** Scrolling by hand: the lines wait, then catch up. */
    _onHand() {
      if (!this._karaoke) return;
      this._stopScroll();
      clearTimeout(this._byHand);
      this._byHand = setTimeout(() => {
        this._byHand = undefined;
        this._center();
      }, BY_HAND);
    }

    _onKeydown(event) {
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End|Tab)$/.test(event.key)) {
        this._onHand();
      }
    }

    _seek(line) {
      clearTimeout(this._byHand);
      this._byHand = undefined;
      this.host.player.seek(Math.max(0, line.time + this._clock.offset));
    }

    _renderLine(line, index) {
      const current = index === this._index;
      if (line.gap) {
        return html`<li
          class="line"
          aria-current=${current ? 'true' : nothing}
          style="--gap: ${line.gap}s; --elapsed: ${current ? this._elapsed : 0}s"
        >
          <button aria-label="Instrumental" @click=${() => this._seek(line)}>
            <span class="dots"
              ><i style="--dot: 0"></i><i style="--dot: 1"></i
              ><i style="--dot: 2"></i
            ></span>
          </button>
        </li>`;
      }
      return html`<li class="line" aria-current=${current ? 'true' : nothing}>
        <button @click=${() => this._seek(line)}>${line.text}</button>
      </li>`;
    }

    _renderLyrics() {
      const plain =
        this._lyrics.plain ??
        this._lines.map(({ text }) => text ?? '').join('\n');
      const size = this.host.settings.get('fontSize') ?? 24;
      // the lines shrink to this, away from the current one: see the CSS
      const far = Math.min(
        1,
        (this.host.settings.get('smallestSize') ?? 18) / size,
      );
      return html`<div
        class="scroller ${this._playing ? '' : 'paused'}"
        style="--lyrics-size: ${size}px; --far: ${far}; --move: ${MOVE}ms"
        tabindex="0"
        role="region"
        aria-label="Lyrics"
        @wheel=${{ handleEvent: () => this._onHand(), passive: true }}
        @touchmove=${{ handleEvent: () => this._onHand(), passive: true }}
        @keydown=${this._onKeydown}
      >
        ${
          this._karaoke
            ? html`<ol class="lines">
                ${this._lines.map((line, index) =>
                  this._renderLine(line, index),
                )}
              </ol>`
            : html`<p class="plain">${plain}</p>`
        }
      </div>`;
    }

    render() {
      switch (this._state) {
        case 'loading':
          return html`<p class="message" role="status">Looking for lyrics…</p>`;
        case 'none':
          return html`<p class="message" role="status">
            No lyrics for this track
          </p>`;
        case 'failed':
          return html`<div class="message" role="status">
            The lyrics could not be loaded.
            <button
              class="btn btn-secondary btn-small"
              @click=${() => this._load(this._track)}
            >
              Try again
            </button>
          </div>`;
        case 'found':
          return this._lyrics.instrumental
            ? html`<p class="message" role="status">Instrumental</p>`
            : this._renderLyrics();
        default:
          return nothing;
      }
    }
  }
  customElements.define(name, LyricsView);
  return name;
}
