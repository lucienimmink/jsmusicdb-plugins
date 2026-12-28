/** What the player needs of a track in the collection. */
export interface Track {
  id: string;
  title: string;
  artist: string;
  /** In the music folder, as `POST /api/media` wants it. */
  path: string;
  /** Where it is in its file, in seconds, for a track of a cue sheet. */
  start?: number;
  end?: number;
  durationMs?: number;
  /** In Hz. */
  sampleRate?: number;
  /** The key of its album. */
  album?: string;
  /** ReplayGain, in dB. */
  trackGain?: number;
  albumGain?: number;
}

interface SourceTrack {
  id: string;
  title?: string;
  file: string;
  duration?: number;
  start?: number;
  end?: number;
  samplerate?: number;
  trackgain?: number;
}
interface SourceAlbum {
  credit?: string;
  folder: string;
  albumgain?: number;
  tracks: SourceTrack[];
}

/** The tracks of `node-music.v2.json` by id. */
export function parseCollection(data: unknown): Map<string, Track> {
  const source = data as {
    version?: number;
    albums?: Record<string, SourceAlbum>;
  } | null;
  if (source?.version !== 2 || !source.albums)
    throw new Error(
      "The server's collection is not in format 2: update node-mp3stream.",
    );
  const tracks = new Map<string, Track>();
  for (const [key, album] of Object.entries(source.albums)) {
    for (const track of album.tracks) {
      tracks.set(track.id, {
        id: track.id,
        title: track.title ?? track.file,
        artist: album.credit ?? '',
        path: `/${album.folder}/${track.file}`.replace(/\/{2,}/g, '/'),
        ...(track.start !== undefined && { start: track.start }),
        ...(track.end !== undefined && { end: track.end }),
        ...(track.duration ? { durationMs: Math.round(track.duration) } : {}),
        ...(track.samplerate && { sampleRate: track.samplerate }),
        album: key,
        ...(track.trackgain && { trackGain: track.trackgain }),
        ...(album.albumgain && { albumGain: album.albumgain }),
      });
    }
  }
  return tracks;
}
