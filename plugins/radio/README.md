# Radio

Radio from your own collection: by an artist, by a track, or by what you listen to on Last.fm. It also keeps the music going when a playlist ends.

Needs JSMusicDB 5.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/radio-artist-light.webp" width="480" alt="Artist radio on the Playlists page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-artist-dark.webp" width="480" alt="Artist radio on the Playlists page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/radio-artist-light-xs.webp" width="200" alt="Artist radio on the Playlists page, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-artist-dark-xs.webp" width="200" alt="Artist radio on the Playlists page, on a phone, in dark mode" /></td>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/radio-light.webp" width="480" alt="The menu of a track with Start artist radio, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-dark.webp" width="480" alt="The menu of a track with Start artist radio, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/radio-light-xs.webp" width="200" alt="The menu of a track with Start artist radio, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-dark-xs.webp" width="200" alt="The menu of a track with Start artist radio, on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

- On the Playlists page, _Radio by preference_ mixes the artists you played most in
  the last three months with others from your collection. It needs a Last.fm account.
- _Artist radio_ on that page starts with the artist you choose, and goes from one
  similar artist to the next. _Refresh_ makes a new one.
- In the menu of a track, or with a right-click, _Start artist radio_ does the same
  for its artist. _Start radio from this track_ plays similar tracks.
- A radio goes on by itself while _Continuous playback_ is on, in Preferences ›
  Playback. _Continue with_ there says what follows any other playlist: one of these
  radios, _Similar tracks_ or _The same decade_.

## How it works

| File                       | What it does                                                             |
| -------------------------- | ------------------------------------------------------------------------ |
| [index.js](index.js)       | `host.trackActions` for the menu, `host.queueProviders` for what follows |
| [pages.js](pages.js)       | `host.playlistSources` for the Playlists page                            |
| [stations.js](stations.js) | Makes the radio by preference and the artist radio, track by track       |
| [pick.js](pick.js)         | Picks similar tracks, and tracks of a decade                             |

In the radio by preference, a third of the tracks is by your top 10 artists, some
are by the 15 after them, and the rest is by anyone else in your collection. Both
radios play the popular tracks of an artist according to Last.fm, no longer than 6
minutes, or 15 for your top 10 and the first track of an artist radio. An artist
comes back after five tracks at the earliest, if there are enough similar ones.

For a radio from a track, Last.fm tells which tracks are similar. When there are
few in your collection, tracks of similar artists join them. The last 300 tracks
are left out, and tracks of one artist are kept apart. In an app without a Last.fm
key, that radio plays music of the same decade, and the other two are not there.
