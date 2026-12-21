# Manual scrobbling

Holds Last.fm scrobbles, ListenBrainz listens or both back, keeps them on
this device, and sends them when you choose. For listening without a
connection, or to check what you played before it goes out.

Needs JSMusicDB 4.7 with plugin support, including `host.scrobbling`,
`host.accounts`, `host.lastfm.scrobble`, `host.listenbrainz.submit` and
the header's _Plugins_ view for plugin pages.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/manual-scrobbling-light.webp" width="480" alt="Saved scrobbles: ten plays waiting for Last.fm, four of them also for ListenBrainz, with buttons to send or clear them, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/manual-scrobbling-dark.webp" width="480" alt="Saved scrobbles: ten plays waiting for Last.fm, four of them also for ListenBrainz, with buttons to send or clear them, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/manual-scrobbling-light-xs.webp" width="200" alt="Saved scrobbles on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/manual-scrobbling-dark-xs.webp" width="200" alt="Saved scrobbles on a phone, in dark mode" /></td>
  </tr>
</table>

## Settings

In Preferences › Plugins › Manual scrobbling.

| Setting                        | Default | Shows when             |
| ------------------------------ | ------- | ---------------------- |
| Hold back Last.fm scrobbles    | On      | Last.fm is linked      |
| Hold back ListenBrainz listens | Off     | ListenBrainz is linked |

With both accounts linked, hold back either or both. A service whose switch
is off gets its scrobbles at once, as usual. "Now playing" and loving a
track are never held back.

## Saved scrobbles

A page in the app's _Plugins_ view, which the header shows once a plugin
has a page: `/plugins/manual-scrobbling/saved`. Its buttons say how many
plays wait for each service.

- **Send** per service, or **Send all**. Last.fm takes 50 a call,
  ListenBrainz 1000 (as an `import`); the plugin sends in batches, oldest
  first, and takes each batch off once the service accepts it. When a call
  fails, the rest stays for next time.
- **Over 14 days old:** Last.fm ignores those. The plugin keeps them back
  from Last.fm and offers to drop them for it; ListenBrainz takes them.
- **Remove** one play, or **clear** one service's list or everything.
- A service that is no longer linked keeps its plays, until you link it
  again or clear them.

One play is one entry, with the services it still has to go to. When the
app cannot hand a play to the plugin, it sends it as usual, so no play is
lost.

## The old list

JSMusicDB kept held-back Last.fm scrobbles itself until 4.5.1, and never
sent them. The plugin takes that list over the first time it runs, for
Last.fm, and the app removes it.

The design is in
[docs/plugins/manual-scrobbling.md](../../docs/plugins/manual-scrobbling.md).
