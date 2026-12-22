# Plan: the plugins on format 2

Status: not started. Part of the move to format 2 described in scanner.py's
`fileformat-plan.md`. Comes after JSMusicDB's next major, which reads
format 2 (see JSMusicDB's `docs/fileformat-v2-plan.md`).

## Why

The plugins never read the collection file; they use `host.library`. Most
of the change passes them by. Two things do reach them:

- **Track IDs change.** Format 2 IDs are 16 hex characters, where format 1
  IDs were about 69 characters of base64. JSMusicDB converts an old ID
  where a plugin looks one up (`host.library.track(id)` and playlist
  sources), so saved data keeps working. Anything outside the app that kept
  an ID sees a new one.
- **The plugin track gets new fields.** `trackMbid` and `artists`, next to
  the existing ones. `artist` and `albumArtist` become the credit as
  displayed ("A & B"), as they already were in practice.

## Per plugin

| Plugin | Uses | Change |
| --- | --- | --- |
| starter | Stores track IDs (`store.js`), lists tracks by `artist` | None needed: `library.track` converts old IDs. Optional: write back the converted ID when `store.js` next saves. Test with a format 1 ID in the store. |
| paste-playlist | Takes lists of IDs (`find.js`, `library.track(id)`) | None needed. Test that a pasted format 1 ID is found. |
| webhook-scrobbler | Sends the track `id` to a webhook | Receivers see new IDs after the upgrade. Document it in `docs/plugins/webhook-scrobbler.md`, with the conversion: `sha1(base64decode(oldId)).slice(0, 16)` in hex. Optional: send `trackMbid` when there is one. |
| manual-scrobbling, history | Names and album MBIDs, not track IDs | Optional: send the release track ID to Last.fm/ListenBrainz when the track has `trackMbid`. |
| lyrics | Caches by name and length, not by ID (`cache.js`) | None. |
| biography | Artist names and MBIDs | None. The artist MBID is now there for more artists, as the scanner looks them up. |
| Visualizers (aurora, beat-ripples, loudness, note-wheel, oscilloscope, ridgelines, spectrum-analyser, tape-reels, vu-meters) | Audio only | None. |

## Documentation

- `docs/PLUGINS-SERVER.md`, "Later: lyrics": the idea of a `hasLyrics` flag
  refers to `node-music.json`. Change it to a track field of format 2
  (`node-music.v2.json`, scanner.py 3). It would be a new field in the
  scanner's format, so it needs a change in scanner.py too.
- `docs/JSMusicDB`: refresh the copied JSMusicDB docs (`PLUGINS.md`) after
  JSMusicDB documents the new track fields.
- `docs/plugins/README.md` and the plugin pages: say that track IDs changed
  format in JSMusicDB's next major and that old IDs are still found.

## Tests

- `test/fake-host.mjs`: give tracks format 2 IDs, and make
  `library.track` find a format 1 ID, as the real host does.
- starter and paste-playlist: a format 1 ID still resolves.
- webhook-scrobbler: the payload carries the format 2 ID.

## Release

No plugin needs a new version to keep working. Release the optional
changes (`trackMbid` in scrobblers, converted IDs in starter) once
JSMusicDB with the new plugin API version is out, and raise each plugin's
minimum API version in its manifest when it uses the new fields.
