# Recently listened

The last tracks you listened to, on the home page, with what plays now on top. Listens
from your other devices and apps are there too, as they come from the service you
scrobble to.

Needs JSMusicDB 5.16 or newer, and the plugin of a service that tells what you
played: [Last.fm](../lastfm/), [ListenBrainz](../listenbrainz/), [Libre.fm](../librefm/),
[teal.fm](../tealfm/) or [Pleroma](../pleroma/).

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/recently-listened-light.webp" width="480" alt="Recently listened on the home page: a row of buttons to choose Last.fm or ListenBrainz, the track that plays now and the last listens, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/recently-listened-dark.webp" width="480" alt="Recently listened on the home page: a row of buttons to choose Last.fm or ListenBrainz, the track that plays now and the last listens, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/recently-listened-light-xs.webp" width="200" alt="Recently listened on the home page: a row of buttons to choose Last.fm or ListenBrainz, the track that plays now and the last listens, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/recently-listened-dark-xs.webp" width="200" alt="Recently listened on the home page: a row of buttons to choose Last.fm or ListenBrainz, the track that plays now and the last listens, on a phone, in dark mode" /></td>
  </tr>
</table>

## Using it

Link an account in Preferences › Accounts. With more than one linked, the buttons above
the list choose which service it is from. The choice is kept on this device.

| Setting          | Default | What it does                       |
| ---------------- | ------- | ---------------------------------- |
| Number of tracks | 4       | How long the list is, from 1 to 10 |

JSMusicDB had this list itself before 5.16. The number of tracks you chose there is
taken over.

## How it works

- The list it showed last is there at once. The service is asked every minute, and ten
  seconds after you listened to something here, only while the home page shows.
- What you listened to here shows right away, until the service has it, for ten minutes
  at most.
- It knows no services itself: `host.scrobbling.recent` asks the plugin of the service,
  and `host.scrobbling.limits` says whether it can tell.
- How a row comes and goes is up to the skin (`--row-motion` and the others).
