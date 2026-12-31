/**
 * New releases: those ListenBrainz knows of, which come from MusicBrainz, by
 * artists in the collection. On the home page, and on the page of an artist.
 */
const API = 'https://api.listenbrainz.org/1/explore/fresh-releases/';
const DAY = 86_400_000;
/** How long what was read is used before it is asked again. */
const FRESH = 3_600_000;
/** How long to wait for another step of the number of days. */
const STEPS = 300;
/** The rows look like the app's, link or not. */
const LINK = 'color: inherit; text-decoration: none';

const day = time => new Date(time).toISOString().slice(0, 10);

/** The page of a release: MusicBrainz has them all, ListenBrainz not yet. */
const linkOf = id => id && `https://musicbrainz.org/release/${id}`;

/** MusicBrainz's own artist for an album by many, whatever it is called. */
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';

const isCompilation = release =>
  release.release_group_secondary_type === 'Compilation' ||
  !!release.artist_mbids?.includes(VARIOUS_ARTISTS) ||
  /^various artists$/i.test(release.artist_credit_name);

/** What MusicBrainz calls it, where that is not what people do. */
const NAMES = {
  Live: 'Live album',
  Remix: 'Remix album',
  'Mixtape/Street': 'Mixtape',
  'DJ-mix': 'DJ mix',
  Spokenword: 'Spoken word',
};

/** What a release is, in a word or two; undefined when nobody knows. */
const typeOf = release => {
  const primary = release.release_group_primary_type;
  const secondary = release.release_group_secondary_type;
  // a live single is a single first
  if (primary === 'Single' || primary === 'EP') return primary;
  if (secondary) return NAMES[secondary] ?? secondary;
  if (isCompilation(release)) return 'Compilation';
  return primary === 'Other' ? undefined : (primary ?? undefined);
};

/** Everything ListenBrainz has for these days, newest first. */
async function fetchReleases({ days, upcoming }, signal) {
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
    .filter(release => !(until && release.release_date >= until))
    .sort((a, b) => b.release_date.localeCompare(a.release_date));
}

/** What an edition adds to a name, between brackets or after a dash. */
const EDITION =
  /^(live|ep|single|explicit)$|\b(edition|version|deluxe|remaster(ed)?|expanded|anniversary|reissue|bonus)\b/i;

/**
 * An album's name to compare by: without what an edition adds, such as
 * `(Live)` or `[Deluxe Edition]`, and without accents and punctuation.
 */
export const albumKey = name => {
  let bare = name.trim();
  for (;;) {
    const [, rest, bracketed, dashed] =
      /^(.*\S)\s*(?:[([]([^()[\]]*)[)\]]|\s[-–—]\s+([^-–—]+))$/.exec(bare) ??
      [];
    if (!rest || !EDITION.test((bracketed ?? dashed).trim())) break;
    bare = rest;
  }
  const key = bare
    .normalize('NFKD')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '');
  return key || bare.toLowerCase();
};

/** Those of the types to show, as the rows need them. */
const pick = (releases, { singles, compilations }) =>
  releases
    .filter(
      release =>
        (singles || release.release_group_primary_type !== 'Single') &&
        (compilations || !isCompilation(release)),
    )
    .map(release => ({
      artist: release.artist_credit_name,
      album: release.release_name,
      link: linkOf(release.release_mbid),
      type: typeOf(release),
      date: release.release_date,
    }));

export const readReleases = async (settings, signal) =>
  pick(await fetchReleases(settings, signal), settings);

/**
 * Each once, newest first: of its editions the first that came out, and a
 * single of the same name apart.
 */
const distinct = releases =>
  [
    ...new Map(
      releases.map(release => [
        `${release.path}\n${release.album.toLowerCase()}\n${release.type}`,
        release,
      ]),
    ).values(),
  ].sort((a, b) => b.date.localeCompare(a.date));

/** When it came or comes out, such as `Tomorrow` or `8 Jan 2027`. */
export const dateText = (date, language, now = new Date()) => {
  const [year, month, dayOfMonth] = date.split('-').map(Number);
  const then = new Date(year, month - 1, dayOfMonth);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // rounded, as a day in which the clock changes is not 24 hours
  const away = Math.round((then - today) / DAY);
  if (Math.abs(away) > 1) {
    return new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(
      then,
    );
  }
  const text = new Intl.RelativeTimeFormat(language, {
    numeric: 'auto',
  }).format(away, 'day');
  return text[0].toUpperCase() + text.slice(1);
};

export function activate(host) {
  const { html, nothing, render } = host.lit;
  let last;

  /** All releases for the days that are set, asked for once an hour. */
  const read = async () => {
    const settings = Object.fromEntries(
      ['days', 'upcoming', 'singles', 'compilations'].map(key => [
        key,
        host.settings.get(key),
      ]),
    );
    const span = `${settings.days} ${settings.upcoming}`;
    if (last?.span !== span || Date.now() - last.at >= FRESH) {
      const mine = {
        span,
        at: Date.now(),
        releases: fetchReleases(settings, host.signal),
      };
      last = mine;
      mine.releases.catch(() => {
        if (last === mine) last = undefined;
      });
    }
    return pick(await last.releases, settings);
  };

  /** Those by artists in the collection, with the artist's page, that are not
   *  in it themselves. */
  const readOwn = async () => {
    const releases = (await read()).filter(
      ({ artist, album }) => artist && album,
    );
    const names = [...new Set(releases.map(({ artist }) => artist))];
    const found = await host.library.match(names.map(artist => ({ artist })));
    const paths = new Map(names.map((name, i) => [name, found[i]?.path]));
    const own = distinct(
      releases
        .map(release => ({ ...release, path: paths.get(release.artist) }))
        .filter(({ path }) => path),
    );
    // what is in the collection already is not new
    const there = await host.library.match(
      own.map(({ artist, album }) => ({ artist, album })),
    );
    // nor is another edition of it
    const artists = [...new Set(own.map(({ artist }) => artist))];
    const albums = new Map(
      await Promise.all(
        artists.map(async artist => [
          artist,
          new Set(
            (await host.library.albums(artist)).map(({ name }) =>
              albumKey(name),
            ),
          ),
        ]),
      ),
    );
    return own.filter(
      ({ artist, album }, i) =>
        !there[i] && !albums.get(artist).has(albumKey(album)),
    );
  };

  const row = ({ artist, album, link, type, date }) => {
    const text = html`<album-art
        artist=${artist}
        album=${album}
        dimension="48"
        static
        style="flex: none; width: 48px; height: 48px"
      ></album-art>
      <span class="row-text">
        <span class="row-title">${album}</span>
        <span class="row-subtitle"
          >${artist}
          ${type ? html`<span class="tag">${type}</span>` : nothing}</span
        >
      </span>
      <time class="row-suffix small muted" datetime=${date}
        >${dateText(date, host.language)}</time
      >`;
    return link
      ? html`<li>
          <a
            class="row"
            style=${LINK}
            href=${link}
            target="_blank"
            rel="noopener"
            >${text}</a
          >
        </li>`
      : html`<li class="row">${text}</li>`;
  };

  /** The panels on show, each with how to draw it again. */
  const shown = new Set();

  const show = async (container, signal, artist) => {
    let latest = 0;
    let filled = false;
    const draw = async () => {
      const mine = ++latest;
      let releases;
      try {
        releases = await readOwn();
      } catch (error) {
        if (!signal.aborted)
          console.error('Unable to read new releases:', error);
        return;
      }
      // a setting changed meanwhile: that draw has the newer list
      if (signal.aborted || mine !== latest) return;
      if (artist)
        releases = releases.filter(({ path }) => path === artist.path);
      if (!releases.length && !filled) return;
      filled = true;
      render(
        releases.length
          ? html`<ul class="boxed-list">
              ${releases.map(row)}
            </ul>`
          : nothing,
        container,
      );
    };
    shown.add(draw);
    signal.addEventListener('abort', () => shown.delete(draw));
    await draw();
  };

  // what shows follows the settings at once; the days wait for the last step,
  // as each number of days is asked for anew
  let waiting;
  host.settings.on('change', ({ key }) => {
    clearTimeout(waiting);
    waiting = setTimeout(
      () => shown.forEach(draw => void draw()),
      key === 'days' ? STEPS : 0,
    );
  });

  host.homePanels.define('fresh', (container, signal) =>
    show(container, signal),
  );
  host.artistPanels.define('fresh', { title: 'New releases', render: show });
}
