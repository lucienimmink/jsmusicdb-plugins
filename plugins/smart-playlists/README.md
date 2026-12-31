# Smart playlists

Playlists that make themselves, from what is in your collection now. You give the rules: an artist, an album, years, a length or a file type.

Needs JSMusicDB 4.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/smart-playlists-light.webp" width="480" alt="A smart playlist of the nineties with its rules, and the tracks it found, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/smart-playlists-dark.webp" width="480" alt="A smart playlist of the nineties with its rules, and the tracks it found, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/smart-playlists-light-xs.webp" width="200" alt="A smart playlist of the nineties with its rules, and the tracks it found, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/smart-playlists-dark-xs.webp" width="200" alt="A smart playlist of the nineties with its rules, and the tracks it found, on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

1. Open Playlists, and choose _Smart playlists_.
2. Choose a playlist, or _New_. Two are there to start with.
3. Fill in the rules. A track has to match all of them; what you leave empty does
   not count. With commas between them, any of the artists, albums or titles will
   do.
4. The playlist shows under the form while you type. Choose a track to play it
   from there. _Shuffle_ makes another one with the same rules.

The rules are kept on this device, not the tracks: new music joins by itself.

## How it works

| File                   | What it does                                            |
| ---------------------- | ------------------------------------------------------- |
| [index.js](index.js)   | `host.playlistSources`: the entry on the playlists page |
| [view.js](view.js)     | The form                                                |
| [rules.js](rules.js)   | Which tracks match, and in what order                   |
| [tracks.js](tracks.js) | All tracks of the collection, also in older apps        |

Nothing leaves the app.
