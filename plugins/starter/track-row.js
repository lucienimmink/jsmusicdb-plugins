/**
 * One track as a row of a boxed list, as the app draws its rows. The page and
 * the home panel share it. The classes come from host.styles.boxedList; a
 * page adopts it, and a home panel has it already.
 *
 * The album art is the app's own <album-art> element: it looks the art up as
 * the app does, shares what the app already found and shows a placeholder
 * when there is none. host.styles.layout sizes it in a row.
 */
export const trackRow = ({ lit: { html } }, track, suffix = '') =>
  html`<li class="row">
    <album-art
      artist=${track.albumArtist || track.artist}
      album=${track.album}
      mbid=${track.mbid ?? ''}
      dimension="70"
      static
    ></album-art>
    <span class="row-text">
      <a class="row-title" href=${track.path}>${track.title}</a>
      <span class="row-subtitle"
        >${[track.artist, track.album].filter(Boolean).join(' · ')}</span
      >
    </span>
    ${suffix}
  </li>`;
