# Similar artists

A button on the artist page that opens a dialog with the artists Last.fm
finds similar, as far as they are in your collection. Each one links to its
artist page, with the number of albums you have of it.

Needs JSMusicDB 4.12 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/similar-artists-light.webp" width="480" alt="Artists similar to Ayreon in a dialog over the artist page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/similar-artists-dark.webp" width="480" alt="Artists similar to Ayreon in a dialog over the artist page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/similar-artists-light-xs.webp" width="200" alt="Artists similar to Ayreon on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/similar-artists-dark-xs.webp" width="200" alt="Artists similar to Ayreon on a phone, in dark mode" /></td>
  </tr>
</table>

## How it works

- The button sends the artist's name to Last.fm, through the app
  (`artist.getSimilar`, up to 100 artists).
- `host.library.match` keeps the ones that are in the collection, in the
  order Last.fm gives them.
- The button does not show in an app without a Last.fm key.

It started as the artist button of [starter](../starter/).
