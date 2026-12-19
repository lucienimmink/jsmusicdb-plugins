# Listening history

A page with what you listened to over a week, a month, a year or all time:
the number of scrobbles and the change from the period before, your top
artists, albums and tracks, a timeline and a listening clock. _This week_ on
the home page shows the top artist, the top album and the number of
scrobbles.

Needs JSMusicDB 4.11 or newer, and a linked Last.fm or ListenBrainz account.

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

## Settings

| Setting              | Default |
| -------------------- | ------- |
| Source               | Last.fm |
| Period to open with  | Week    |
| This week            | On      |
| Only your collection | Off     |

_Source_ only shows when both accounts are linked.

## Cache

Answers are kept on the device. The page shows the kept one at once, and
asks for a newer one when it is more than an hour old. The counts behind the
Last.fm timeline are kept for good once their day, month or year is over.

The design is in JSMusicDB's
[docs/plugins/history.md](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/plugins/history.md).
