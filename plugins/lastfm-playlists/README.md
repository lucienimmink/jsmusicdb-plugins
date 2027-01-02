# Last.fm playlists

Your loved tracks and your most played tracks on [Last.fm](https://www.last.fm) as playlists, played from your own collection.

Needs JSMusicDB 5.16 or newer, and the [Last.fm](../lastfm/) plugin.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/lastfm-playlists-light.webp" width="480" alt="The most played tracks on the playlists page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lastfm-playlists-dark.webp" width="480" alt="The most played tracks on the playlists page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/lastfm-playlists-light-xs.webp" width="200" alt="The most played tracks on the playlists page, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lastfm-playlists-dark-xs.webp" width="200" alt="The most played tracks on the playlists page, on a phone, in dark mode" /></td>
  </tr>
</table>

## Using it

Link Last.fm in Preferences › Accounts. The playlists page then has two more:

- **Loved tracks on Last.fm:** the tracks you love, the last one first, up to 1000.
- **Most played tracks on Last.fm:** those of the last three months, with how often
  you played each. The playlist size in Preferences › Playback is how many.

Click a track to play from there. With continuous playback on, the playlist is
read again when it ends. _Refresh_ reads it now.

## How it works

The numbers come from Last.fm through the app, and a track shows when it is in
your collection. JSMusicDB had these playlists itself before 5.16.
