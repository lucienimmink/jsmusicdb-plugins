import type { Track } from '../src/collection.ts';
import type { Mpv, MpvEvent } from '../src/mpv.ts';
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
  #id = 0;

  async start(): Promise<void> {}
  async close(): Promise<void> {}

  async command(
    args: unknown[],
    reply?: (data: unknown) => void,
  ): Promise<unknown> {
    this.commands.push(args);
    if (args[0] === 'playlist-clear') this.list.splice(1);
    if (args[0] !== 'loadfile') return null;
    const [, url, mode, , options] = args as [
      string,
      string,
      string,
      number,
      string,
    ];
    const entry = { id: ++this.#id, url, options };
    reply?.({ playlist_entry_id: entry.id });
    if (mode === 'append') this.list.push(entry);
    else {
      this.list = [entry];
      this.emit({ event: 'start-file', playlist_entry_id: entry.id });
      if (this.plays) this.emit({ event: 'playback-restart' });
    }
    return null;
  }

  emit(event: MpvEvent): void {
    this.onevent?.(event);
  }
  at(seconds: number): void {
    this.emit({ event: 'property-change', name: 'time-pos', data: seconds });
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
