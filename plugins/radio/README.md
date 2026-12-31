# Radio

Starts a radio from any track, with music from your collection that goes with it, and keeps the music going when a playlist ends.

Needs JSMusicDB 5.17 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/radio-light.webp" width="480" alt="The menu of a track with Start radio from this track, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-dark.webp" width="480" alt="The menu of a track with Start radio from this track, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/radio-light-xs.webp" width="200" alt="The menu of a track with Start radio from this track, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/radio-dark-xs.webp" width="200" alt="The menu of a track with Start radio from this track, on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

- Choose _Start radio from this track_ in the menu of a track, or right-click it.
  The radio starts with that track and goes on until you choose something else.
- In Preferences › Playback, _Continue with_ says what follows when any playlist
  ends: _Similar tracks_ or _The same decade_. That needs _Continuous playback_.

## How it works

| File                 | What it does                                                             |
| -------------------- | ------------------------------------------------------------------------ |
| [index.js](index.js) | `host.trackActions` for the menu, `host.queueProviders` for what follows |
| [pick.js](pick.js)   | Picks the tracks                                                         |

Last.fm tells which tracks are similar; those in your collection play. When there
are few, tracks of similar artists join them. The last 300 tracks are left out,
and tracks of one artist are kept apart. In an app without a Last.fm key, a radio
plays music of the same decade.
