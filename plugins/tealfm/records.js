/** What teal.fm keeps of a play: the records of its lexicons (fm.teal.*). */

/** The most bytes a name may have. */
const MAX_NAME = 256;
const encoder = new TextEncoder();

/** A name that is not too long, cut between two characters. */
export const fit = text => {
  if (encoder.encode(text).length <= MAX_NAME) return text;
  let kept = '';
  let size = 0;
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    size += encoder.encode(segment).length;
    if (size > MAX_NAME) break;
    kept += segment;
  }
  return kept;
};

const mbid = id => `mbid:${id}`;

/** A track as teal.fm has it (fm.teal.feed.defs#playView). */
export const playView = (track, agent) => {
  const artists = track.artists?.length ? track.artists : [track.artist];
  return {
    trackName: fit(track.title),
    artists: artists.map((name, index) => ({
      artistName: fit(name),
      ...(track.artistMbids?.length === artists.length && {
        artistMbId: mbid(track.artistMbids[index]),
      }),
    })),
    ...(track.album && { releaseName: fit(track.album) }),
    ...(track.mbid && { releaseMbId: mbid(track.mbid) }),
    ...(track.trackMbid && { trackMbId: mbid(track.trackMbid) }),
    ...(track.recordingMbid && { recordingMbId: mbid(track.recordingMbid) }),
    ...(track.duration && { duration: Math.round(track.duration) }),
    submissionClientAgent: agent,
  };
};

const DIGITS = '234567abcdefghijklmnopqrstuvwxyz';

/**
 * The key of a play: a TID, which is a time in microseconds and ten bits of
 * the one who made it. Those below a second come from the names instead of a
 * clock, so a play that is sent again, as the answer got lost, gets the same
 * key and is not there twice.
 */
export const playKey = async ({ artist, title, album }, scrobbledAt) => {
  const names = encoder.encode(JSON.stringify([artist, title, album ?? '']));
  const hash = new DataView(await crypto.subtle.digest('SHA-256', names));
  const micros =
    BigInt(Math.floor(scrobbledAt)) * 1_000_000n +
    BigInt(hash.getUint32(0) % 1_000_000);
  let rest = (micros << 10n) | BigInt(hash.getUint16(4) & 1023);
  let key = '';
  for (let i = 0; i < 13; i++) {
    key = DIGITS[Number(rest & 31n)] + key;
    rest >>= 5n;
  }
  return key;
};

/** A record of a play, for the home page of the app. */
export const toListen = ({
  trackName,
  artists,
  artistNames,
  releaseName,
  releaseMbId,
  playedTime,
}) => ({
  artist: (
    artists?.map(({ artistName }) => artistName) ??
    artistNames ??
    []
  ).join(', '),
  title: trackName,
  album: releaseName ?? '',
  mbid: releaseMbId?.replace(/^mbid:/, '') || undefined,
  listenedAt: Math.floor(Date.parse(playedTime) / 1000) || 0,
});
