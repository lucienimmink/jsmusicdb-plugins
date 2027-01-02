/** All tracks of the collection, read once until it changes. */
export function createTracks(host) {
  let reading;
  const read = async () => {
    try {
      // since JSMusicDB 5.16; before it, there is no such call
      const all = await host.library.tracks();
      if (all.length) return all;
    } catch {
      // album by album, then
    }
    const albums = (await host.library.albums()).filter(({ artist }) => artist);
    const lists = await Promise.all(
      albums.map(({ artist, name }) => host.library.tracks(artist, name)),
    );
    return [...new Map(lists.flat().map(track => [track.id, track])).values()];
  };
  host.on('library-refresh', () => (reading = undefined));
  return () => {
    reading ??= read();
    reading.catch(() => (reading = undefined));
    return reading;
  };
}
