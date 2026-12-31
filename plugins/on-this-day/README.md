# On this day

What you listened to on this day in earlier years, on the home page: the album you played most that day.

Needs JSMusicDB 4.11 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/on-this-day-light.webp" width="480" alt="On this day on the home page: an album for each earlier year, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/on-this-day-dark.webp" width="480" alt="On this day on the home page: an album for each earlier year, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/on-this-day-light-xs.webp" width="200" alt="On this day on the home page: an album for each earlier year, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/on-this-day-dark-xs.webp" width="200" alt="On this day on the home page: an album for each earlier year, on a phone, in dark mode" /></td>
  </tr>
</table>

It needs a linked Last.fm or ListenBrainz account; with both, it reads Last.fm.
ListenBrainz needs JSMusicDB 5.17. An album that is in your collection opens its
page.

## How it works

[days.js](days.js) reads the listens of this day in each of the last 15 years, with
`host.lastfm` or `host.listenbrainz`, once a day. The five most recent years with
listens show.
