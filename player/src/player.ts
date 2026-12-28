import type { Track } from './collection.ts';
import {
  bandCommands,
  equalizer,
  fading,
  filters,
  PLAIN,
  sameBands,
  sameSettings,
  type Settings,
  silent,
  type Sound,
} from './filters.ts';
import { loadfileHasIndex, type Mpv, type MpvEvent } from './mpv.ts';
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
  /** The sound may be changed, as with ReplayGain: no longer bit for bit. */
  shared?: boolean;
}

/** A track as mpv has it in its list. */
interface Entry {
  track: Track;
  /** Tries after it broke off, since it last played well. */
  retries: number;
  /** What it plays with. */
  settings: Settings;
  /** Its equalizer as mpv made it: commands may have changed it since. */
  eq: string;
  /** It changed while it played: the filters are not those of `settings`. */
  changed?: boolean;
}

interface Upcoming {
  next?: string[] | undefined;
  playlist?: HandoverPlaylist | undefined;
}

const AHEAD_MS = 60_000;
const START_MS = 4000;
const PLAYED_WELL_MS = 5000;
/** The gain for a track without ReplayGain, in dB: the same as in the app. */
const UNTAGGED_GAIN = -11;
/** This close to the end of a track, the next one stays with mpv as it is. */
const KEEP_NEXT_MS = 5000;
/** How long a fade of 50 ms takes to get through mpv's filters. */
const FADED_MS = 120;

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
  /** The album that plays as a whole, at its album gain. */
  #album: string | undefined;
  /** As the app has it; one that doesn't say gets ReplayGain. */
  #sound: Sound | undefined;
  /** The current track ended before the next one was there. */
  #over = false;
  #paused = false;
  /** Whether the current entry makes sound, or could. */
  #ready = false;
  #failed = false;
  /** In the file, in seconds. */
  #time = 0;
  #startedAt = 0;
  #waiting: { resolve: () => void; reject: (error: Error) => void } | undefined;
  /** What mpv said went wrong with the audio device, since the track started. */
  #deviceErrors: string[] = [];
  #loadfileHasIndex = true;

  constructor(options: PlayerOptions) {
    this.#options = {
      log: () => {},
      aheadMs: AHEAD_MS,
      startMs: START_MS,
      shared: false,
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
      sound,
      ...upcoming
    }: {
      positionMs?: number;
      autoplay?: boolean;
      sound?: Sound | undefined;
    } & Upcoming = {},
  ): Promise<void> {
    this.#generation++;
    this.#over = false;
    const track = await this.#find(id);
    const url = await this.#options.library.mediaUrl(track.path);
    this.#album = await this.#wholeAlbum(track, upcoming);
    this.#sound = sound;
    await this.#ensureMpv();
    this.#follow(id, upcoming);
    this.#deviceErrors = [];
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
    const playing = this.#current;
    if (!playing) return;
    const album = await this.#wholeAlbum(playing.track, upcoming);
    // it may have moved on, or stopped
    const current = this.#current;
    if (!current) return;
    this.#album = album;
    const before = this.#upcoming[0];
    this.#generation++;
    this.#follow(current.track.id, upcoming);
    if (this.#upcoming[0] === before) return;
    await this.#dropNext();
    this.#queueNext();
  }

  /** How the music sounds from now on, on a shared device. */
  async setSound(sound: Sound | undefined): Promise<void> {
    if (!this.#options.shared || !this.#current) return;
    this.#sound = sound;
    await this.#adjust();
    const next =
      this.#nextId === undefined ? undefined : this.#entries.get(this.#nextId);
    if (!next || sameSettings(next.settings, this.#settings(next.track)))
      return;
    const { durationMs = 0, positionMs = 0 } = this.state();
    // too late to hand it over anew without a gap: it changes once it plays
    if (durationMs - positionMs < KEEP_NEXT_MS) return;
    await this.#dropNext();
    this.#queueNext();
  }

  /** Changes the current track to how it should sound by now. */
  async #adjust(): Promise<void> {
    const id = this.#currentId;
    const entry = this.#current;
    if (!entry) return;
    const { settings: from } = entry;
    const to = this.#settings(entry.track);
    if (sameSettings(from, to)) return;
    const { sampleRate } = entry.track;
    entry.settings = to;
    entry.changed = true;
    if (sameBands(from.bands, to.bands)) {
      await this.#filter(fading(from, to, entry.eq));
      for (const command of bandCommands(from.bands, to.bands, sampleRate))
        if (this.#currentId === id) await this.#options.mpv.command(command);
    } else {
      // other filters start from nothing: in silence that is not heard
      if (!this.#paused) {
        await this.#filter(fading(from, silent(from), entry.eq));
        await new Promise(resolve => setTimeout(resolve, FADED_MS));
      }
      entry.eq = equalizer(to.bands, sampleRate);
      if (this.#currentId === id)
        await this.#filter(fading(silent(to), to, entry.eq));
    }
    // mpv was at the next track already: that one got it
    const now = this.#current;
    if (now && this.#currentId !== id) await this.#settle(now);
  }

  /** Gives the current track its filters without what changed them. */
  async #settle(entry: Entry): Promise<void> {
    const { settings, track } = entry;
    entry.changed = false;
    entry.eq = equalizer(settings.bands, track.sampleRate);
    await this.#filter(filters(settings, track.sampleRate));
  }

  /** For the file that plays only: the next one has its own. */
  async #filter(filter: string): Promise<void> {
    await this.#options.mpv.command([
      'set_property',
      'file-local-options/af',
      filter,
    ]);
  }

  /** Takes the next track back from mpv, unless it just started. */
  async #dropNext(): Promise<void> {
    const id = this.#nextId;
    if (id === undefined) return;
    // all but the current one
    await this.#options.mpv.command(['playlist-clear'], () => {
      if (this.#nextId !== id) return;
      this.#entries.delete(id);
      this.#nextId = undefined;
    });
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
    const current = this.#current;
    if (!current) return;
    const { track } = current;
    // mpv makes its filters anew after this, as they were at first
    if (current.changed) await this.#settle(current);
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
      this.#loadfileHasIndex = loadfileHasIndex(
        await mpv.command(['get_property', 'mpv-version']),
      );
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

  /** The album of `track` when all that plays with it is of that one. */
  async #wholeAlbum(
    track: Track,
    { next, playlist }: Upcoming,
  ): Promise<string | undefined> {
    const { album } = track;
    if (!this.#options.shared || album === undefined) return undefined;
    const ids = new Set(playlist?.trackIds ?? next);
    ids.delete(track.id);
    // the last one of an album stays as loud as the rest of it
    if (!ids.size) return this.#album === album ? album : undefined;
    for (const id of ids)
      if ((await this.#options.library.track(id))?.album !== album)
        return undefined;
    return album;
  }

  #settings(track: Track): Settings {
    if (!this.#options.shared) return PLAIN;
    const { balance = 0, equalizer: eq } = this.#sound ?? {};
    return {
      gain: this.#gain(track) + (eq?.preamp ?? 0),
      balance,
      bands: eq?.bands ?? [],
    };
  }

  /** ReplayGain in dB, and never louder than the file, as in the app. */
  #gain({ album, albumGain, trackGain }: Track): number {
    if (this.#sound?.replayGain === false) return 0;
    const whole = album !== undefined && album === this.#album;
    return Math.min((whole ? albumGain : trackGain) || UNTAGGED_GAIN, 0);
  }

  #add(
    track: Track,
    url: string,
    mode: 'replace' | 'append-play',
    start = track.start ?? 0,
  ): Promise<unknown> {
    const settings = this.#settings(track);
    const filter = filters(settings, track.sampleRate);
    const eq = equalizer(settings.bands, track.sampleRate);
    const options = [
      ...(start > 0 ? [`start=${cut(start)}`] : []),
      ...(track.end !== undefined ? [`end=${cut(track.end)}`] : []),
      // a filter, not mpv's volume: that one also changes what is still in the
      // buffer of the track before
      // with its length, as it has commas of its own
      ...(filter ? [`af=%${filter.length}%${filter}`] : []),
    ];
    return this.#options.mpv.command(
      [
        'loadfile',
        url,
        mode,
        ...(this.#loadfileHasIndex ? [-1] : []),
        options.join(','),
      ],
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
        this.#entries.set(id, { track, retries: 0, settings, eq });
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
        // also when the current one ends just now: then it starts at once
        await this.#add(track, url, 'append-play');
      } catch (error) {
        if (generation !== this.#generation) return;
        this.#options.log(`Skipped a track: ${(error as Error).message}`);
        // the server can still play it when this one ends, if it finds it
        this.#upcoming = [];
      } finally {
        this.#queueing = false;
      }
      if (this.#over && this.#nextId === undefined) this.#goOn();
      else this.#queueNext();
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
    this.#over = false;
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
        if (this.#ready && !this.#deviceErrors.length) this.#plays();
        else void this.#checkDevice();
        return;
      case 'property-change':
        if (event.name === 'time-pos' && typeof event.data === 'number')
          this.#moved(event.data);
        return;
      case 'log-message':
        if (event.prefix?.startsWith('ao') && event.text)
          this.#deviceErrors.push(event.text);
        this.#options.log(`mpv: ${event.text?.trim() ?? ''}`);
        return;
      case 'end-file':
        if (event.playlist_entry_id === this.#currentId) this.#ended(event);
        return;
    }
  }

  #plays(): void {
    this.#ready = true;
    this.#waiting?.resolve();
    this.#changed();
    this.#queueNext();
  }

  /** mpv's errors can come later than this, and need not be the end. */
  async #checkDevice(): Promise<void> {
    const id = this.#currentId;
    const output = await this.#options.mpv
      .command(['get_property', 'current-ao'])
      .catch(() => undefined);
    if (id !== this.#currentId || !this.#current) return;
    if (!output) {
      // the reason may still be on its way
      if (!this.#deviceErrors.length)
        await new Promise(resolve => setTimeout(resolve, 50));
      if (id === this.#currentId) this.#deviceFailed();
      return;
    }
    this.#deviceErrors = [];
    this.#plays();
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
    this.#over = false;
    if (this.#currentId !== undefined) this.#entries.delete(this.#currentId);
    this.#currentId = id;
    this.#nextId = undefined;
    this.#upcoming.shift();
    this.#generation++;
    this.#ready = true;
    this.#deviceErrors = [];
    this.#time = this.#current?.track.start ?? 0;
    this.#startedAt = this.#time;
    this.#changed();
    // the sound changed when it was with mpv already
    void this.#adjust().catch((error: Error) =>
      this.#options.log(error.message),
    );
  }

  #ended({ reason, file_error }: MpvEvent): void {
    const current = this.#current;
    if (!current) return;
    if (reason === 'eof') {
      // with a next track, start-file comes at once
      if (this.#nextId !== undefined) return;
      this.#over = true;
      // it may be on its way to mpv
      if (!this.#queueing) this.#goOn();
      return;
    }
    if (reason !== 'error') return;
    if (/audio output/i.test(file_error ?? '')) {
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

  /** The next one was not in time for mpv: it plays now, after a short gap. */
  #goOn(): void {
    const [next, ...upcoming] = this.#upcoming;
    if (next !== undefined) {
      void this.load(next, { next: upcoming, sound: this.#sound }).catch(
        (error: Error) => this.#broken(error),
      );
      return;
    }
    this.#forget();
    this.#changed();
  }

  #deviceFailed(): void {
    const message = deviceMessage(this.#deviceErrors.join(' '));
    this.#deviceErrors = [];
    void this.#options.mpv.command(['stop']).catch(() => undefined);
    this.#broken(new PlayerError('TARGET_UNAVAILABLE', message));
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

/**
 * mpv rounds a time down to a sample. One that falls right on a sample could
 * end up on either side of it, and play that sample twice or not at all: a
 * microsecond later, less than half a sample, it cannot.
 */
const cut = (seconds: number) => (seconds + 1e-6).toFixed(9);

/** ALSA says "Device or resource busy", Windows AUDCLNT_E_DEVICE_IN_USE. */
function deviceMessage(errors: string): string {
  if (/busy|in[ _]use/i.test(errors))
    return 'The audio device is in use by another program.';
  if (/EXCLUSIVE_MODE_NOT_ALLOWED/i.test(errors))
    return 'Windows does not let a program have the audio device to itself: allow it in the sound settings of the device.';
  return 'The audio device could not be opened.';
}

const trackLength = ({
  start = 0,
  end,
  durationMs,
}: Track): number | undefined =>
  end !== undefined ? Math.round((end - start) * 1000) : durationMs;
