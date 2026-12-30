import type { Track } from '../src/collection.ts';
import type { Mpv, MpvEvent, Target } from '../src/mpv.ts';
import type { Library } from '../src/player.ts';

export const settle = () => new Promise(resolve => setTimeout(resolve, 5));

/** mpv as far as the player knows it: a list, and events when told to. */
export class FakeMpv implements Mpv {
  onevent: ((event: MpvEvent) => void) | undefined;
  onexit: (() => void) | undefined;
  commands: unknown[][] = [];
  /** The entries in its list, the one it plays first. */
  list: { id: number; url: string; options: string }[] = [];
  /** Whether a file plays once it is loaded. */
  plays = true;
  /** The audio output it has, if it has one. */
  output: string | undefined = 'alsa';
  version = 'mpv v0.41.0';
  #id = 0;

  async start(): Promise<void> {}
  async close(): Promise<void> {}
  /** The devices it was started again with. */
  targets: Target[] = [];
  /** For how many files the device is still in use. */
  busy = 0;
  async retarget(target: Target): Promise<void> {
    this.targets.push(target);
    this.list = [];
  }

  async command(
    args: unknown[],
    reply?: (data: unknown) => void,
  ): Promise<unknown> {
    this.commands.push(args);
    if (args[0] === 'playlist-clear') {
      this.list.splice(1);
      reply?.(null);
    }
    if (args[1] === 'mpv-version') return this.version;
    if (args[1] === 'current-ao') {
      if (!this.output) throw new Error('mpv: property unavailable');
      return this.output;
    }
    if (args[0] !== 'loadfile') return null;
    const [, url, mode] = args as [string, string, string];
    const options = args.at(-1) as string;
    const entry = { id: ++this.#id, url, options };
    reply?.({ playlist_entry_id: entry.id });
    if (mode === 'append-play' && this.list.length) this.list.push(entry);
    else {
      this.list = [entry];
      this.emit({ event: 'start-file', playlist_entry_id: entry.id });
      if (this.busy > 0) {
        this.busy--;
        this.emit({
          event: 'log-message',
          prefix: 'ao/alsa',
          text: 'Device or resource busy',
        });
        this.emit({
          event: 'end-file',
          reason: 'error',
          file_error: 'audio output initialization failed',
          playlist_entry_id: entry.id,
        });
      } else if (this.plays) this.emit({ event: 'playback-restart' });
    }
    return null;
  }

  emit(event: MpvEvent): void {
    this.onevent?.(event);
  }
  at(seconds: number): void {
    this.emit({ event: 'property-change', name: 'time-pos', data: seconds });
  }
  cachedTo(seconds: number | undefined): void {
    this.emit({
      event: 'property-change',
      name: 'demuxer-cache-time',
      data: seconds,
    });
  }
  /** The file ends, and the next in the list starts. */
  end(reason = 'eof', file_error?: string): void {
    const [ended] = this.list.splice(0, 1);
    this.emit({
      event: 'end-file',
      reason,
      playlist_entry_id: ended!.id,
      ...(file_error && { file_error }),
    });
    if (this.list[0])
      this.emit({ event: 'start-file', playlist_entry_id: this.list[0].id });
  }
}

export const track = (id: string, more: Partial<Track> = {}): Track => ({
  id,
  title: id.toUpperCase(),
  artist: 'Someone',
  path: `/${id}.flac`,
  durationMs: 200_000,
  ...more,
});

export class FakeLibrary implements Library {
  readonly tracks: Map<string, Track>;
  asked = 0;
  constructor(...tracks: Track[]) {
    this.tracks = new Map(tracks.map(each => [each.id, each]));
  }
  async track(id: string): Promise<Track | undefined> {
    return this.tracks.get(id);
  }
  async mediaUrl(path: string): Promise<string> {
    return `http://music${path}?${++this.asked}`;
  }
}
