# Listening history

A page with what you listened to over a week, a month, a year or all time:
the number of scrobbles and the change from the period before, your top
artists, albums and tracks, a timeline and a listening clock. _This week_ on
the home page shows the top artist, the top album and the number of
scrobbles.

Needs JSMusicDB 6.0 or newer, and a linked account of the
[Last.fm](../lastfm/) or [ListenBrainz](../listenbrainz/) plugin.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/history-light.webp" width="480" alt="Listening history for a month: the scrobbles with the change from the month before, the top artist, album and track, the timeline and the listening clock, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/history-dark.webp" width="480" alt="Listening history for a month: the scrobbles with the change from the month before, the top artist, album and track, the timeline and the listening clock, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/history-light-xs.webp" width="200" alt="Listening history for a month on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/history-dark-xs.webp" width="200" alt="Listening history for a month on a phone, in dark mode" /></td>
  </tr>
</table>

The page is at `/plugins/history`. The period is part of the address, such as
`/plugins/history/month`: `week`, `month`, `year` or `all`.

## Where the numbers come from

The plugin keeps no scrobbles of its own. It reads those of the account you
linked, so what you played on other devices counts too. With both accounts
linked, you choose one on the page; they are not added up, as both usually
hold the same scrobbles.

- **Last.fm** counts up to now: a week is the last seven days. It has no
  listening clock for a year or all time, and for a month the clock uses at
  most the last 2000 scrobbles.
- **ListenBrainz** works its statistics out once a day, so today's listens
  show up later. A new account has none yet.

Music in your collection links to its page. The rest is marked as not in
your collection, or left out with _Only your collection_.

Last.fm corrects the artists of scrobbles, now and then to another artist: it
makes _Kalandra_ of your collection _Petr Kalandra_. For an artist you do not
have, the plugin looks for one with a name like it in your collection, and asks
Last.fm whether it corrects that name to this one. If so, you see your own.
Your scrobbles at Last.fm stay as they are.

## Settings

| Setting                           | Default |
| --------------------------------- | ------- |
| Source                            | Last.fm |
| Period to open with               | Week    |
| This week                         | On      |
| Only your collection              | Off     |
| Artist names from your collection | On      |

_Source_ can be chosen once both accounts are linked.

Until JSMusicDB 4.16 listening history was part of the app. What you had set
there moves to the plugin, and old addresses such as `/history/month` open it.

## Cache

Answers are kept on the device. The page shows the kept one at once, and
asks for a newer one when it is more than an hour old. The counts behind the
Last.fm timeline are kept for good once their day, month or year is over.

The design is in [docs/plugins/history.md](../../docs/plugins/history.md).
