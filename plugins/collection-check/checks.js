/** What may be wrong in a collection. Each check gives rows to show. */

const plain = text =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The name without "(Deluxe Edition)" and such; all of it when that is all. */
const loose = name => {
  const short = name.replace(/\s*[([][^)\]]*[)\]]/g, '').trim();
  return plain(short) || plain(name) || name;
};

/** The folder of a file: two albums of one name are in two. */
const folder = file => file.slice(0, Math.max(0, file.lastIndexOf('/')));
/** A folder per disc is still one album. */
const albumFolder = file =>
  folder(file).replace(/\/(cd|disc|disk)\s*\d+[^/]*$/i, '');

/** A track's page is its album's, with the track in the query. */
const albumPath = path => path.split('?')[0];

/** The albums, each with its tracks. */
export const albumsOf = tracks =>
  [
    ...Map.groupBy(
      tracks.filter(({ album }) => album),
      ({ path, file }) => `${albumPath(path)}\n${albumFolder(file)}`,
    ).values(),
  ].map(list => ({
    name: list[0].album,
    artist: list[0].albumArtist,
    path: albumPath(list[0].path),
    year: list[0].year,
    types: [...new Set(list.map(({ type }) => type))].sort(),
    tracks: list,
  }));

const typesOf = ({ types }) => types.map(type => type.toUpperCase()).join(', ');
const row = (album, detail) => ({
  name: album.name,
  artist: album.artist,
  path: album.path,
  detail,
});

/** The numbers that are not there, from 1 to the last one of each disc. */
export const missingNumbers = tracks => {
  const discs = Map.groupBy(
    tracks.filter(({ number }) => number > 0),
    ({ disc }) => disc || 1,
  );
  return [...discs].flatMap(([disc, list]) => {
    const has = new Set(list.map(({ number }) => number));
    const last = Math.max(...has);
    // numbered like 101, 102: no gaps to tell
    if (last > 99 && !has.has(1)) return [];
    const missing = [];
    for (let i = 1; i <= last; i++) if (!has.has(i)) missing.push(i);
    return missing.length ? [{ disc, missing, discs: discs.size }] : [];
  });
};

const gaps = tracks =>
  missingNumbers(tracks)
    .map(({ disc, missing, discs }) => {
      const some = missing.slice(0, 8).join(', ');
      const more = missing.length > 8 ? ` and ${missing.length - 8} more` : '';
      return `${discs > 1 ? `disc ${disc}: ` : ''}${some}${more}`;
    })
    .join('; ');

export const CHECKS = [
  {
    id: 'twice',
    title: 'Twice',
    about:
      'Albums that are there more than once, such as an MP3 and a FLAC version, or another edition.',
    find: albums =>
      [
        ...Map.groupBy(
          albums,
          ({ artist, name }) => `${plain(artist) || artist}\n${loose(name)}`,
        ).values(),
      ]
        .filter(list => list.length > 1)
        .flatMap(list =>
          list.map(album =>
            row(
              album,
              `${album.tracks.length} tracks, ${typesOf(album)}${album.year ? `, ${album.year}` : ''}`,
            ),
          ),
        ),
  },
  {
    id: 'gaps',
    title: 'Missing tracks',
    about: 'Albums whose track numbers have gaps.',
    find: albums =>
      albums.flatMap(album => {
        const missing = gaps(album.tracks);
        return missing ? [row(album, `Not there: ${missing}`)] : [];
      }),
  },
  {
    id: 'year',
    title: 'No year',
    about: 'Albums without a year in their tags.',
    find: albums =>
      albums
        .filter(({ year }) => !year)
        .map(album => row(album, typesOf(album))),
  },
  {
    id: 'mixed',
    title: 'Mixed types',
    about: 'Albums with tracks of more than one file type.',
    find: albums =>
      albums
        .filter(({ types }) => types.length > 1)
        .map(album =>
          row(
            album,
            album.types
              .map(
                type =>
                  `${album.tracks.filter(track => track.type === type).length} ${type.toUpperCase()}`,
              )
              .join(', '),
          ),
        ),
  },
  {
    id: 'musicbrainz',
    title: 'No MusicBrainz ID',
    about:
      'Albums that are not linked to MusicBrainz. With the ID, album art and new releases are found more surely.',
    find: albums =>
      albums
        .filter(({ tracks }) => !tracks.some(({ mbid }) => mbid))
        .map(album => row(album, typesOf(album))),
  },
];

const byArtist = (a, b) =>
  a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name);

/** All checks, with what they found. */
export const check = tracks => {
  const albums = albumsOf(tracks).sort(byArtist);
  return CHECKS.map(({ id, title, about, find }) => ({
    id,
    title,
    about,
    rows: find(albums),
  }));
};
