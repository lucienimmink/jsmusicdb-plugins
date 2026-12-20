const API = 'https://lrclib.net/api/get';

/**
 * Asks LRCLIB for a track's lyrics: `{ synced?, plain?, instrumental? }`, or
 * undefined when it has none. Rejects when LRCLIB cannot be reached.
 */
export async function findLyrics(track, signal) {
  const ask = async album => {
    const params = new URLSearchParams({
      artist_name: track.artist,
      track_name: track.title,
    });
    if (album) params.set('album_name', album);
    // within two seconds, so a live version does not get the album's timings
    if (track.duration) params.set('duration', Math.round(track.duration));
    const response = await fetch(`${API}?${params}`, { signal });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`LRCLIB: HTTP ${response.status}`);
    return response.json();
  };
  // it refuses a track it knows on another album, such as a compilation
  const found =
    (await ask(track.album)) ?? (track.album ? await ask('') : undefined);
  if (!found) return undefined;
  const { syncedLyrics, plainLyrics, instrumental } = found;
  if (syncedLyrics || plainLyrics) {
    return {
      ...(syncedLyrics && { synced: syncedLyrics }),
      ...(plainLyrics && { plain: plainLyrics.trim() }),
    };
  }
  return instrumental ? { instrumental: true } : undefined;
}
