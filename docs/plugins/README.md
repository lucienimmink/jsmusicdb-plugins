# Plugins

Features that moved out of the app, or that never were in it, written down so
they can be built as plugins. Each page describes what the feature does, what
the plugin should do and what it needs from the plugin host. The host itself
is described in the [plugin plan](../PLUGINS-PLAN.md), and how to write a
plugin in [PLUGINS.md](../PLUGINS.md), with working examples in
[`examples/plugins/`](../../examples/plugins/).

Track ids changed format in JSMusicDB 5, which reads the collection in format
2 (scanner.py 3): they are 16 hex characters, where they were about 69
characters of base64. The app still finds a track by an id from before, in
`host.library.track` and when it plays tracks by id, and gives it back with
the new id, so data a plugin saved keeps working. Anything outside the app
that kept an id sees a new one; the
[webhook scrobbler](../../plugins/webhook-scrobbler/README.md#track-ids) shows
how to convert one.

| Plugin                                    | What it does                                                                           | Status                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------- |
| [Manual scrobbling](manual-scrobbling.md) | Saves Last.fm scrobbles on the device and sends them when you choose.                  | Removed from the app after 4.5.1 |
| [Listening history](history.md)           | What you listened to last week, last month or last year, from Last.fm or ListenBrainz. | Built into the app               |
| [Lyrics](lyrics.md)                       | The lyrics of the playing track over the album art, karaoke style when timed.          | Idea                             |
| [Biography](biography.md)                 | A button on the artist and album pages that opens their biography in a dialog.         | Idea                             |
