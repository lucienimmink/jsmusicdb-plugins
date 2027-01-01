/** A seek may land just before the line it was for, in seconds. */
const TOLERANCE = 0.05;
/** The shortest wait, in ms, for audio that does not move on. */
const SHORTEST = 50;

/** The index of the line at `time`, or -1 before the first. */
export function lineAt(lines, time) {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= time + TOLERANCE) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/**
 * Follows the playing track: calls `onLine(index, elapsed)` when another line
 * is current, and after a seek, with how far into it the music is. One timer
 * runs, for the start of the next line, and none while nothing plays. It asks
 * for the time again when it goes off, so a stream that stalls does not run
 * ahead.
 */
export class Clock {
  #host;
  #onLine;
  #lines = [];
  #index;
  #timer;
  #view;

  /** `view` is the window the lyrics are in: another one may be hidden. */
  constructor(host, onLine, signal, view = globalThis) {
    this.#view = view;
    this.#host = host;
    this.#onLine = onLine;
    const options = { signal };
    const again = () => this.restart();
    host.player.on('seek', again, options);
    host.player.on('playback-state', again, options);
    // a hidden tab slows timers down
    host.on('visibility-change', again, options);
    host.settings.on('change', ({ key }) => key === 'offset' && again(), {
      signal,
    });
    signal.addEventListener('abort', () => this.set([]), { once: true });
  }

  /** In seconds: how much later than its time a line shows. */
  get offset() {
    return (this.#host.settings.get('offset') ?? 0) / 1000;
  }

  /** The lines to follow; an empty list stops it. */
  set(lines) {
    this.#lines = lines;
    this.restart();
  }

  /** Looks where the music is, and says so even when it is the same line. */
  restart() {
    this.#index = undefined;
    this.#update();
  }

  #update() {
    this.#view.clearTimeout(this.#timer);
    if (!this.#lines.length) return;
    const time = this.#host.player.currentTime() - this.offset;
    const index = lineAt(this.#lines, time);
    if (index !== this.#index) {
      this.#index = index;
      this.#onLine(index, Math.max(0, time - (this.#lines[index]?.time ?? 0)));
    }
    const next = this.#lines[index + 1];
    if (!next || this.#host.player.state !== 'playing') return;
    this.#timer = this.#view.setTimeout(
      () => this.#update(),
      Math.max(SHORTEST, (next.time - time) * 1000),
    );
  }
}
