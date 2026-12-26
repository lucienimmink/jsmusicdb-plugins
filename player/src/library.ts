import type { Track } from './collection.ts';
import type { Library } from './player.ts';

export interface LibrarySource {
  collection(): Promise<Map<string, Track>>;
  mediaUrl(path: string): Promise<string>;
}

/** The server's collection, read once, and again after a scan. */
export class ServerLibrary implements Library {
  readonly #server: LibrarySource;
  #tracks: Promise<Map<string, Track>> | undefined;

  constructor(server: LibrarySource) {
    this.#server = server;
  }

  refresh(): Promise<Map<string, Track>> {
    const loading = this.#server.collection();
    this.#tracks = loading;
    loading.catch(() => {
      if (this.#tracks === loading) this.#tracks = undefined;
    });
    return loading;
  }

  async track(id: string): Promise<Track | undefined> {
    const known = this.#tracks;
    const track = (await (known ?? this.refresh())).get(id);
    // new since the collection was read
    return track ?? (known ? (await this.refresh()).get(id) : undefined);
  }

  mediaUrl(path: string): Promise<string> {
    return this.#server.mediaUrl(path);
  }
}
