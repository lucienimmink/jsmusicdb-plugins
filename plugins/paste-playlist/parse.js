/**
 * Reads pasted text as a list of tracks: one per line, as a website, a text
 * file or a playlist file has them. Each line gives the ways it can be read,
 * most likely first; the collection decides which one it has.
 */

/** Between an artist and a title: a dash with spaces, or a tab. */
const SEPARATOR = /\s+[-–—]\s+|\t/;
/** A number before the line, as in a numbered list: `1.`, `01)`, `#1`. */
const NUMBER = /^(?:#?\d{1,3}[.):]|\(\d{1,3}\))\s*/;
/** A length after the line: `3:45`, `(3:45)`, `[1:02:03]`. */
const LENGTH = /\s*[([]?\b\d{1,2}(?::\d{2}){1,2}[)\]]?\s*$/;
/** What a title has besides its name: `(Live)`, `[2011 Remaster]`. */
const EXTRA = /\s*[([][^)\]]*[)\]]\s*/g;
/** A guest in the artist: `feat. Someone`, `ft. Someone`, `& Someone`. */
const GUEST = /\s+(?:feat\.?|ft\.?|featuring|with|&|and|x)\s+.*$/i;
/** The audio files a playlist file names. */
const AUDIO = /\.(?:flac|mp3|m4a|aac|ogg|opus|wav|wma|aiff?|alac|ape|wv)$/i;

const unquote = text => text.replace(/^["'“‘](.*)["'”’]$/, '$1').trim();

/** A title as the collection may have it: also without its extras. */
const titles = title => {
  const plain = unquote(title);
  // `Title - 2011 Remaster`: the part before the next dash
  const first = plain.split(SEPARATOR)[0];
  return [
    plain,
    plain.replace(EXTRA, ' ').trim(),
    first,
    first.replace(EXTRA, ' ').trim(),
  ];
};

const artists = artist => {
  const plain = unquote(artist);
  return [plain, plain.replace(GUEST, '').trim()];
};

/** Each way to read `artist` and `title`, once. */
const readings = pairs => {
  const seen = new Set();
  return pairs.flatMap(([artist, title]) =>
    artists(artist).flatMap(a =>
      titles(title).flatMap(t => {
        const key = `${a}\n${t}`.toLowerCase();
        if (!a || !t || seen.has(key)) return [];
        seen.add(key);
        return [{ artist: a, title: t }];
      }),
    ),
  );
};

/** `Artist - Title`, `Title - Artist` or `Title by Artist`. */
const readLine = text => {
  const line = text.replace(NUMBER, '').replace(LENGTH, '').trim();
  const by = /^(.+?)\s+by\s+(.+)$/i.exec(line);
  const [first, ...rest] = line.split(SEPARATOR);
  const pairs = [];
  if (rest.length) {
    const second = rest.join(' - ');
    pairs.push([first, second], [second, first]);
    // `Artist - Album - Title`, as a file name may have it
    if (rest.length > 1) pairs.push([first, rest.at(-1)]);
  }
  if (by) pairs.push([by[2], by[1]]);
  return readings(pairs);
};

/** `Music/Artist/Album/01 - Title.flac`: a title and an artist from a path. */
const readPath = path => {
  const parts = path.split(/[\\/]/).filter(Boolean);
  const file = parts
    .at(-1)
    .replace(AUDIO, '')
    .replace(/^\d{1,3}\s*[-.]?\s*/, '');
  const fromName = readLine(file);
  const folder = parts.at(-3);
  return folder ? [...readings([[folder, file]]), ...fromName] : fromName;
};

/** The track ids of a list the app used to take: `[{ "id": "…" }]`. */
const readIds = text => {
  if (!/^\s*\[/.test(text)) return undefined;
  try {
    const list = JSON.parse(text);
    if (!Array.isArray(list)) return undefined;
    const ids = list.map(item => (typeof item === 'string' ? item : item?.id));
    return ids.every(id => typeof id === 'string') ? ids : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The tracks in `text`, in order: each with the line it came from, and
 * either the ways to read it (`readings`) or its `id`.
 */
export function parse(text) {
  const ids = readIds(text);
  if (ids) return ids.map(id => ({ line: id, id }));
  const tracks = [];
  // in an M3U file, the line after #EXTINF is the file it names
  let named = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const info = /^#EXTINF:[^,]*,(.*)$/i.exec(line);
    if (info) {
      tracks.push({ line: info[1].trim(), readings: readLine(info[1]) });
      named = true;
      continue;
    }
    if (
      line.startsWith('#') ||
      /^\[playlist\]$|^(?:numberofentries|version)=/i.test(line)
    )
      continue;
    // a .pls file: File1=…, Title1=…
    const pls = /^(file|title)\d+=(.*)$/i.exec(line);
    if (pls) {
      if (pls[1].toLowerCase() === 'title') {
        tracks.push({ line: pls[2], readings: readLine(pls[2]) });
      }
      continue;
    }
    // the file after #EXTINF: a path or an address, not another track
    const file = named && /[\\/]|^\w+:/.test(line);
    named = false;
    if (file) continue;
    if (AUDIO.test(line)) {
      tracks.push({ line, readings: readPath(line) });
      continue;
    }
    const readings = readLine(line);
    if (readings.length) tracks.push({ line, readings });
    else tracks.push({ line, readings: [], title: unquote(line) });
  }
  return tracks;
}
