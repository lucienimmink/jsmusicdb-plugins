# Paste a playlist

Makes a playlist of pasted text, with the tracks of your collection that it
names. It is an entry on the playlists page: _Paste a playlist_.

Needs JSMusicDB 4.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/paste-playlist-light.webp" width="480" alt="Paste a playlist on the playlists page: a pasted list of nine tracks, the one line that is not in the collection, and the playlist made of the other eight, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/paste-playlist-dark.webp" width="480" alt="Paste a playlist on the playlists page: a pasted list of nine tracks, the one line that is not in the collection, and the playlist made of the other eight, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/paste-playlist-light-xs.webp" width="200" alt="Paste a playlist on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/paste-playlist-dark-xs.webp" width="200" alt="Paste a playlist on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

1. Open Playlists, and choose _Paste a playlist_.
2. Paste a list of tracks, one per line, or choose _Open a file…_ for a
   playlist file. Give it a name if you like.
3. The playlist shows under the form while you type. Lines that are not in
   your collection are listed, so you can correct them.
4. Choose a track to play the playlist from there.

The text stays until you choose _Clear_, also after a restart.

## What it reads

- `Artist - Title`, `Title - Artist` and `Title by Artist`, with a dash, an
  en dash, an em dash or a tab between them. Which is the artist is found out
  in the collection.
- Numbers before a line, such as `1.` or `03)`, and lengths after it, such as
  `(3:45)`, are left out.
- Extras such as `(Remastered 2011)`, `[Live]` or ` - 2011 Remaster`, and
  guests such as `feat. Someone`, when the collection's title is without them.
- Case, accents and punctuation do not matter: `beyonce` finds `Beyoncé`.
- An M3U or M3U8 playlist, by its `#EXTINF` titles, or else by the artist
  folder and file name of each path. A PLS playlist, by its titles.
- A line with only a title, when there is one track of that name.
- The list of track ids that the app used to take: `[{ "id": "…" }]`. Ids
  from before JSMusicDB 5, which changed their format, are still found.

## How it works

| File                 | What it does                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| [index.js](index.js) | `host.playlistSources.define`: loads the form only when the entry is chosen                         |
| [view.js](view.js)   | The form, drawn with the app's classes; shows what it found with `source.show`                      |
| [parse.js](parse.js) | Reads the text: each line with the ways it can be read                                              |
| [find.js](find.js)   | `host.library.match` for every reading at once, then `host.library.search` for the lines still open |

What you pasted is kept in the plugin's storage, on this device. Nothing leaves
the app.
