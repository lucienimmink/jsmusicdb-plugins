import type { Track } from './collection.ts';
import type { Mpv, MpvEvent } from './mpv.ts';
import {
  type HandoverPlaylist,
  type PlaybackState,
  PlayerError,
} from './types.ts';

/** Where the player gets its music. */
export interface Library {
  /** Undefined for a track that is not in the collection. */
  track(id: string): Promise<Track | undefined>;
  mediaUrl(path: string): Promise<string>;
}

export interface PlayerOptions {
  mpv: Mpv;
  library: Library;
  /** The state changed, or the time moved on. */
  changed: (state: PlaybackState) => void;
  log?: (message: string) => void;
  /** How long before a track ends the next one is handed to mpv, in ms. */
  aheadMs?: number;
  /** How long a track may take to start: the server waits 5 seconds. */
  startMs?: number;
}

/** A track as mpv has it in its list. */
interface Entry {
  track: Track;
  /** Tries after it broke off, since it last played well. */
  retries: number;
}

interface Upcoming {
  next?: string[] | undefined;
  playlist?: HandoverPlaylist | undefined;
}

const AHEAD_MS = 60_000;
const START_MS = 4000;
const PLAYED_WELL_MS = 5000;

/**
 * Plays tracks through mpv, one after the other without a gap: mpv gets the
 * next one while the current one plays, and moves on to it by itself.
 */
export class Player {
  readonly #options: Required<PlayerOptions>;
  /** By mpv's id of the entry in its list. */
  readonly #entries = new Map<number, Entry>();
  /** The entry mpv is at. */
  #currentId: number | undefined;
  #nextId: number | undefined;
  /** The ids of the tracks after the current one. */
  #upcoming: string[] = [];
  /** Counts up when what follows changes: work for the old list stops. */
  #generation = 0;
  #queueing = false;
  #paused = false;
  /** Whether the current entry makes sound, or could. */
  #ready = false;
  #failed = false;
  /** In the file, in seconds. */
  #time = 0;
  #startedAt = 0;
  #waiting: { resolve: () => void; reject: (error: Error) => void } | undefined;
  /** What mpv last said went wrong with the audio device. */
  #deviceError: string | undefined;

  constructor(options: PlayerOptions) {
    this.#options = {
      log: () => {},
      aheadMs: AHEAD_MS,
      startMs: START_MS,
      ...options,
    };
    options.mpv.onevent = event => this.#onevent(event);
    options.mpv.onexit = () => {
      this.#options.log('mpv stopped; it starts again with the next track.');
      this.#forget();
      this.#failed = true;
      this.#fail(new PlayerError('INTERNAL_ERROR', 'The player stopped.'));
      this.#changed();
    };
  }

  get #current(): Entry | undefined {
    return this.#currentId === undefined
      ? undefined
      : this.#entries.get(this.#currentId);
  }

  get loaded(): boolean {
    return this.#current !== undefined;
  }

  state(): PlaybackState {
    const current = this.#current;
    if (!current) return { transport: this.#failed ? 'error' : 'stopped' };
    const { track } = current;
    const durationMs = trackLength(track);
    const positionMs = Math.max(
      0,
      Math.round((this.#time - (track.start ?? 0)) * 1000),
    );
    return {
      transport: this.#paused
        ? 'paused'
        : this.#ready
          ? 'playing'
          : 'transitioning',
      trackId: track.id,
      positionMs:
        durationMs === undefined
          ? positionMs
          : Math.min(positionMs, durationMs),
      ...(durationMs !== undefined && { durationMs }),
    };
  }

  /** Resolves once it plays, or is ready when it is not to start. */
  async load(
    id: string,
    {
      positionMs = 0,
      autoplay = true,
      ...upcoming
    }: { positionMs?: number; autoplay?: boolean } & Upcoming = {},
  ): Promise<void> {
    this.#generation++;
    const track = await this.#find(id);
    const url = await this.#options.library.mediaUrl(track.path);
    await this.#ensureMpv();
    this.#follow(id, upcoming);
    this.#deviceError = undefined;
    this.#failed = false;
    this.#paused = !autoplay;
    await this.#options.mpv.command(['set_property', 'pause', !autoplay]);
    const started = this.#started();
    try {
      await this.#add(
        track,
        url,
        'replace',
        (track.start ?? 0) + positionMs / 1000,
      );
    } catch (error) {
      this.#fail(error as Error);
    }
    await started;
  }

  /** What plays after the current track, without touching that one. */
  async setUpcoming(upcoming: Upcoming): Promise<void> {
    const current = this.#current;
    if (!current) return;
    const before = this.#upcoming[0];
    this.#generation++;
    this.#follow(current.track.id, upcoming);
    if (this.#upcoming[0] === before) return;
    if (this.#nextId !== undefined) {
      this.#entries.delete(this.#nextId);
      this.#nextId = undefined;
      // all but the current one
      await this.#options.mpv.command(['playlist-clear']);
    }
    this.#queueNext();
  }

  async play(): Promise<void> {
    await this.#setPaused(false);
  }

  async pause(): Promise<void> {
    await this.#setPaused(true);
  }

  /** Stops, and lets go of the device. */
  async stop(): Promise<void> {
    this.#forget();
    this.#failed = false;
    await this.#options.mpv.command(['stop']).catch(() => undefined);
    this.#changed();
  }

  async seek(positionMs: number): Promise<void> {
    const track = this.#current?.track;
    if (!track) return;
    const seconds = (track.start ?? 0) + positionMs / 1000;
    await this.#options.mpv.command(['seek', seconds, 'absolute+exact']);
    this.#time = seconds;
    this.#changed();
  }

  async #setPaused(paused: boolean): Promise<void> {
    await this.#options.mpv.command(['set_property', 'pause', paused]);
    this.#paused = paused;
    this.#changed();
  }

  async #ensureMpv(): Promise<void> {
    const { mpv } = this.#options;
    try {
      await mpv.start();
      await mpv.command(['observe_property', 1, 'time-pos']);
      await mpv.command(['request_log_messages', 'error']);
    } catch (error) {
      throw new PlayerError('TARGET_UNAVAILABLE', (error as Error).message);
    }
  }

  async #find(id: string): Promise<Track> {
    const track = await this.#options.library.track(id);
    if (!track)
      throw new PlayerError(
        'MEDIA_NOT_FOUND',
        'The track is not in the collection.',
      );
    return track;
  }

  /** The tracks after `id`: from the whole playlist when there is one. */
  #follow(id: string, { next, playlist }: Upcoming): void {
    if (playlist) {
      // the player may be a track further than the other device knows
      const at =
        playlist.trackIds[playlist.index] === id
          ? playlist.index
          : playlist.trackIds.indexOf(id, playlist.index);
      if (at >= 0) {
        this.#upcoming = playlist.trackIds.slice(at + 1);
        return;
      }
    }
    this.#upcoming = [...(next ?? [])];
    // the same: the list can still begin with the track that plays
    if (this.#upcoming[0] === id && !playlist) this.#upcoming.shift();
  }

  #add(
    track: Track,
    url: string,
    mode: 'replace' | 'append',
    start = track.start ?? 0,
  ): Promise<unknown> {
    const options = [
      ...(start > 0 ? [`start=${start}`] : []),
      ...(track.end !== undefined ? [`end=${track.end}`] : []),
    ];
    return this.#options.mpv.command(
      ['loadfile', url, mode, -1, options.join(',')],
      data => {
        const id = (data as { playlist_entry_id?: number } | null)
          ?.playlist_entry_id;
        if (id === undefined) return;
        if (mode === 'replace') {
          this.#entries.clear();
          this.#nextId = undefined;
          this.#ready = false;
          this.#time = start;
          this.#startedAt = start;
          this.#currentId = id;
        } else {
          this.#nextId = id;
        }
        this.#entries.set(id, { track, retries: 0 });
        if (mode === 'replace') this.#changed();
      },
    );
  }

  /** Hands mpv the next track, once the current one is near its end. */
  #queueNext(): void {
    const current = this.#current;
    const id = this.#upcoming[0];
    if (
      !current ||
      !this.#ready ||
      id === undefined ||
      this.#nextId !== undefined ||
      this.#queueing
    )
      return;
    const { durationMs, positionMs } = this.state();
    if (
      durationMs !== undefined &&
      durationMs - (positionMs ?? 0) > this.#options.aheadMs
    )
      return;
    const generation = this.#generation;
    this.#queueing = true;
    void (async () => {
      try {
        const track = await this.#find(id);
        const url = await this.#options.library.mediaUrl(track.path);
        if (generation !== this.#generation || this.#current !== current)
          return;
        await this.#add(track, url, 'append');
      } catch (error) {
        if (generation !== this.#generation) return;
        this.#options.log(`Skipped a track: ${(error as Error).message}`);
        // the server can still play it when this one ends, if it finds it
        this.#upcoming = [];
      } finally {
        this.#queueing = false;
      }
      this.#queueNext();
    })();
  }

  #started(): Promise<void> {
    this.#waiting?.reject(
      new PlayerError('INTERNAL_ERROR', 'Another track started.'),
    );
    return new Promise<void>((resolve, reject) => {
      // slow, but on its way: the state says so
      const timer = setTimeout(
        () => this.#waiting?.resolve(),
        this.#options.startMs,
      );
      const done = () => {
        clearTimeout(timer);
        this.#waiting = undefined;
      };
      this.#waiting = {
        resolve: () => (done(), resolve()),
        reject: error => (done(), reject(error)),
      };
    });
  }

  #fail(error: Error): void {
    this.#waiting?.reject(error);
  }

  #forget(): void {
    this.#generation++;
    this.#entries.clear();
    this.#currentId = undefined;
    this.#nextId = undefined;
    this.#upcoming = [];
    this.#ready = false;
    this.#paused = false;
    this.#time = 0;
  }

  #changed(): void {
    this.#options.changed(this.state());
  }

  #onevent(event: MpvEvent): void {
    switch (event.event) {
      case 'start-file':
        if (
          event.playlist_entry_id === this.#nextId &&
          this.#nextId !== undefined
        )
          this.#movedOn(this.#nextId);
        return;
      case 'playback-restart':
        if (!this.#current) return;
        // mpv says it plays, also without a device to play on
        if (this.#deviceError !== undefined) return this.#deviceFailed();
        this.#ready = true;
        this.#waiting?.resolve();
        this.#changed();
        this.#queueNext();
        return;
      case 'property-change':
        if (event.name === 'time-pos' && typeof event.data === 'number')
          this.#moved(event.data);
        return;
      case 'log-message':
        // the first says why: "Device or resource busy"
        if (
          event.prefix?.startsWith('ao') &&
          /open|init/i.test(event.text ?? '')
        )
          this.#deviceError ??= event.text?.trim();
        this.#options.log(`mpv: ${event.text?.trim() ?? ''}`);
        return;
      case 'end-file':
        if (event.playlist_entry_id === this.#currentId) this.#ended(event);
        return;
    }
  }

  #moved(time: number): void {
    const current = this.#current;
    if (!current || !this.#ready) return;
    this.#time = time;
    if ((time - this.#startedAt) * 1000 > PLAYED_WELL_MS) current.retries = 0;
    this.#options.changed(this.state());
    this.#queueNext();
  }

  /** mpv went on to the next track by itself, without a gap. */
  #movedOn(id: number): void {
    if (this.#currentId !== undefined) this.#entries.delete(this.#currentId);
    this.#currentId = id;
    this.#nextId = undefined;
    this.#upcoming.shift();
    this.#generation++;
    this.#ready = true;
    this.#time = this.#current?.track.start ?? 0;
    this.#startedAt = this.#time;
    this.#changed();
  }

  #ended({ reason, file_error }: MpvEvent): void {
    const current = this.#current;
    if (!current) return;
    if (reason === 'eof') {
      // with a next track, start-file comes at once
      if (this.#nextId !== undefined) return;
      const next = this.#upcoming[0];
      if (next !== undefined) {
        // not in time for mpv: it plays now, after a short gap
        const upcoming = this.#upcoming.slice(1);
        void this.load(next, { next: upcoming }).catch((error: Error) =>
          this.#broken(error),
        );
        return;
      }
      this.#forget();
      this.#changed();
      return;
    }
    if (reason !== 'error') return;
    if (
      this.#deviceError !== undefined ||
      /audio output/i.test(file_error ?? '')
    ) {
      this.#deviceFailed();
      return;
    }
    if (current.retries < 2) {
      void this.#retry(current);
      return;
    }
    this.#broken(
      new PlayerError(
        'MEDIA_NOT_REACHABLE',
        `The track could not be played (${file_error ?? 'unknown'}).`,
      ),
    );
  }

  #deviceFailed(): void {
    const busy = /busy/i.test(this.#deviceError ?? '');
    this.#deviceError = undefined;
    void this.#options.mpv.command(['stop']).catch(() => undefined);
    this.#broken(
      new PlayerError(
        'TARGET_UNAVAILABLE',
        busy
          ? 'The audio device is in use by another program.'
          : 'The audio device could not be opened.',
      ),
    );
  }

  /** The address was over, or the connection: again from where it was. */
  async #retry(entry: Entry): Promise<void> {
    const generation = this.#generation;
    const { track, retries } = entry;
    const time = this.#time;
    this.#options.log(`Loading "${track.title}" again.`);
    try {
      const url = await this.#options.library.mediaUrl(track.path);
      if (generation !== this.#generation) return;
      await this.#add(track, url, 'replace', time);
      const again = this.#current;
      if (again) again.retries = retries + 1;
    } catch (error) {
      if (generation === this.#generation) this.#broken(error as Error);
    }
  }

  #broken(error: Error): void {
    // the one that asked for the track says it
    if (!this.#waiting) this.#options.log(error.message);
    this.#forget();
    this.#failed = true;
    this.#fail(error);
    this.#changed();
  }
}

const trackLength = ({
  start = 0,
  end,
  durationMs,
}: Track): number | undefined =>
  end !== undefined ? Math.round((end - start) * 1000) : durationMs;
