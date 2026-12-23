/**
 * The dialog of the button on the artist page. It shows what the titles tell
 * at once, then asks MusicBrainz about the albums they leave unsure, and
 * follows what it answers.
 */
import { compare, kinds } from './compare.js';

const LABELS = {
  ep: 'EP',
  single: 'Single',
  live: 'Live',
  compilation: 'Compilation',
  other: 'Other',
};

/** Newest first; without a date last. */
const byDate = (a, b) =>
  b.date.localeCompare(a.date) || a.title.localeCompare(b.title);

/** Whether a date, maybe only a year or a month, is still to come. */
const isUpcoming = date =>
  date > new Date().toISOString().slice(0, date.length);

export function openMissing(host, discography, artist) {
  const { css, html, nothing, render } = host.lit;

  const albumRow = group => {
    const credit = group.credit || artist.name;
    const facts = [
      group.date.slice(0, 4),
      credit === artist.name ? '' : credit,
    ].filter(Boolean);
    return html`<li class="row">
      <album-art
        artist=${credit}
        album=${group.title}
        dimension="70"
        static
      ></album-art>
      <span class="row-text">
        <a
          class="row-title"
          href="https://musicbrainz.org/release-group/${group.id}"
          target="_blank"
          rel="noopener noreferrer"
          >${group.title}</a
        >
        ${
          facts.length
            ? html`<span class="row-subtitle">${facts.join(' · ')}</span>`
            : nothing
        }
      </span>
      ${
        isUpcoming(group.date)
          ? html`<span class="tag">Upcoming</span>`
          : nothing
      }
      ${kinds(group).map(
        kind => html`<span class="tag">${LABELS[kind]}</span>`,
      )}
    </li>`;
  };

  /** Those the collection has under another of their artists. */
  const ownedElsewhere = async groups => {
    const shared = groups.filter(({ artists }) => artists.length > 1);
    const queries = shared.flatMap(({ id, title, credit, artists }) =>
      [credit, ...artists].map(name => ({ id, artist: name, album: title })),
    );
    if (!queries.length) return new Set();
    const found = await host.library.match(
      queries.map(({ artist: name, album }) => ({ artist: name, album })),
    );
    return new Set(queries.filter((_, i) => found[i]).map(({ id }) => id));
  };

  const list = async (container, signal) => {
    const show = content => {
      // closed while it was looking
      if (!signal.aborted) render(content, container);
    };

    const found = await discography.read(artist, signal);
    if (!found) {
      show(
        html`<p>
          MusicBrainz has no artist, or more than one, with this name. Look up
          the missing MusicBrainz IDs in Preferences › Collection to tell who it
          is.
        </p>`,
      );
      return;
    }
    const wanted = found.groups
      .filter(group => kinds(group).every(kind => host.settings.get(kind)))
      .sort(byDate);
    const albums = await host.library.albums(artist.name);
    const elsewhere = await ownedElsewhere(wanted);
    const releases = await discography.knownReleases(albums);

    const draw = note => {
      const { owned, unsure } = compare(found.groups, albums, releases);
      const missing = wanted.filter(
        ({ id }) => !owned.has(id) && !elsewhere.has(id),
      );
      const summary = !wanted.length
        ? 'MusicBrainz lists nothing of the kinds chosen in this plugin’s settings.'
        : missing.length
          ? `${missing.length} of ${wanted.length} not in your collection.`
          : 'Your collection has them all.';
      show(
        html`<p role="status">${summary} ${note?.(unsure.length) ?? nothing}</p>
          ${
            found.complete
              ? nothing
              : html`<p>
                  MusicBrainz lists more than fits here: this is only a part.
                </p>`
          }
          ${
            missing.length
              ? html`<ul class="boxed-list">
                  ${missing.map(albumRow)}
                </ul>`
              : nothing
          }`,
      );
      return unsure;
    };

    const checking = left =>
      left
        ? `Checking ${left} more ${left === 1 ? 'album' : 'albums'} of yours…`
        : '';
    let unsure = draw(checking);
    try {
      while (unsure.length && !signal.aborted) {
        const [{ mbid }] = unsure;
        releases.set(mbid, await discography.releaseGroup(mbid));
        unsure = draw(checking);
      }
    } catch (error) {
      console.warn('Missing albums: not every album was checked', error);
      draw(() => 'Not all of your albums could be checked.');
    }
  };

  return host.dialog.open({
    title: `Missing from ${artist.name}`,
    styles: [
      host.styles.layout,
      host.styles.tag,
      css`
        loading-indicator {
          display: block;
          width: 64px;
          margin: 2rem auto;
        }
      `.styleSheet,
    ].filter(Boolean),
    async render(container, signal) {
      render(
        html`<loading-indicator
          label="Looking for missing albums"
        ></loading-indicator>`,
        container,
      );
      try {
        await list(container, signal);
      } catch (error) {
        if (signal.aborted) return;
        console.warn('Missing albums: none found', error);
        render(html`<p>MusicBrainz could not be reached.</p>`, container);
      }
    },
  });
}
