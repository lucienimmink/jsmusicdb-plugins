# Collection check

A page with what may be wrong in your collection, in the _Plugins_ view.

Needs JSMusicDB 4.11 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/collection-check-light.webp" width="480" alt="Collection check: albums with gaps in their track numbers, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/collection-check-dark.webp" width="480" alt="Collection check: albums with gaps in their track numbers, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/collection-check-light-xs.webp" width="200" alt="Collection check: albums with gaps in their track numbers, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/collection-check-dark-xs.webp" width="200" alt="Collection check: albums with gaps in their track numbers, on a phone, in dark mode" /></td>
  </tr>
</table>

## What it finds

| Check             |                                                                    |
| ----------------- | ------------------------------------------------------------------ |
| Twice             | An album in MP3 and FLAC, or in more than one edition              |
| Missing tracks    | Gaps in the track numbers of a disc                                |
| No year           | Albums without a year in their tags                                |
| Mixed types       | Albums with more than one file type, such as a few MP3s among FLAC |
| No MusicBrainz ID | Albums that are not linked to MusicBrainz                          |

It only looks: it changes no files. Not everything it finds is wrong. You may well
want two editions, or have only bought half an album. A track that is missing at
the end cannot be seen from the numbers.

## How it works

[checks.js](checks.js) has the checks, each a function from albums to rows; add
one there to have it on the page. An album is the tracks of one album page in one
folder. Nothing leaves the app.
