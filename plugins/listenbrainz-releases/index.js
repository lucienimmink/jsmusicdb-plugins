/**
 * New releases: gives the app the releases ListenBrainz knows of, which come
 * from MusicBrainz. The app shows those by artists in the collection.
 */
const API = 'https://api.listenbrainz.org/1/explore/fresh-releases/';
const DAY = 86_400_000;

const day = time => new Date(time).toISOString().slice(0, 10);

/** The page of a release: MusicBrainz has them all, ListenBrainz not yet. */
const linkOf = id => id && `https://musicbrainz.org/release/${id}`;

/** MusicBrainz's own artist for an album by many, whatever it is called. */
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';

const isCompilation = release =>
  release.release_group_secondary_type === 'Compilation' ||
  !!release.artist_mbids?.includes(VARIOUS_ARTISTS) ||
  /^various artists$/i.test(release.artist_credit_name);

export async function readReleases(
  { days, upcoming, singles, compilations },
  signal,
) {
  const url = new URL(API);
  url.search = new URLSearchParams({
    release_date: day(Date.now()),
    days: String(days),
    past: 'true',
    future: String(upcoming),
    sort: 'release_date',
  });
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`ListenBrainz answers ${response.status}`);
  const { payload } = await response.json();
  const until = upcoming ? undefined : day(Date.now() + DAY);
  return (payload?.releases ?? [])
    .filter(
      release =>
        (singles || release.release_group_primary_type !== 'Single') &&
        (compilations || !isCompilation(release)) &&
        !(until && release.release_date >= until),
    )
    .sort((a, b) => b.release_date.localeCompare(a.release_date))
    .map(release => ({
      artist: release.artist_credit_name,
      album: release.release_name,
      link: linkOf(release.release_mbid),
    }));
}

export function activate(host) {
  // defined anew, the app asks again
  const define = () => {
    const settings = {
      days: host.settings.get('days'),
      upcoming: host.settings.get('upcoming'),
      singles: host.settings.get('singles'),
      compilations: host.settings.get('compilations'),
    };
    host.releaseSources.define('fresh', {
      title: 'ListenBrainz',
      read: () => readReleases(settings, host.signal),
    });
  };
  define();
  host.settings.on('change', define);
}
