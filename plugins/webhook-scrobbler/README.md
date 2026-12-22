# Webhook scrobbler

Sends every scrobble, and optionally every track that starts, to a URL of
your own as JSON. For a home automation, a log of your own or a scrobbler
JSMusicDB does not know. It has no UI apart from its settings.

Needs JSMusicDB 4.7 with plugin support.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/webhook-scrobbler-light.webp" width="480" alt="The settings of Webhook scrobbler in Preferences › Plugins, with a webhook URL filled in, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/webhook-scrobbler-dark.webp" width="480" alt="The settings of Webhook scrobbler in Preferences › Plugins, with a webhook URL filled in, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/webhook-scrobbler-light-xs.webp" width="200" alt="The settings of Webhook scrobbler on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/webhook-scrobbler-dark-xs.webp" width="200" alt="The settings of Webhook scrobbler on a phone, in dark mode" /></td>
  </tr>
</table>

## Settings

In Preferences › Plugins › Webhook scrobbler.

| Setting     | Default | What it does                                   |
| ----------- | ------- | ---------------------------------------------- |
| Webhook URL | Empty   | Where to send to; `http://` or `https://` only |
| Now playing | Off     | Also send each track when it starts            |

Without a URL, the plugin sends nothing.

## What it sends

A `POST` with `Content-Type: application/json`. When the app scrobbles a
track:

```json
{
  "event": "scrobble",
  "track": {
    "id": "…",
    "title": "…",
    "artist": "…",
    "album": "…",
    "duration": 245
  },
  "loved": false,
  "listenedAt": 1765843200
}
```

With _Now playing_ on, when a track starts:

```json
{ "event": "now-playing", "track": { "id": "…", "title": "…" } }
```

`track` is the whole track as the plugin API describes it; `listenedAt` is
in seconds. A scrobble goes out whether or not Last.fm or ListenBrainz is
linked.

The request comes from the browser, so the URL must accept cross-origin
requests from your JSMusicDB: answer the `OPTIONS` preflight with
`Access-Control-Allow-Origin` and `Access-Control-Allow-Headers:
Content-Type`. A failed request is logged in the console and not tried again.

## Track ids

Since JSMusicDB 5, which reads the collection in format 2 (scanner.py 3), a
track's `id` is 16 hex characters, such as `"3f9a0c21d4e87b65"`. Before, it
was about 69 characters of base64. After the upgrade a receiver sees a new id
for every track, also for one it got before.

To match ids you kept from before, convert the old one: the new id is the
first 16 hex characters of the SHA-1 of the base64-decoded old id.

```js
import { createHash } from 'node:crypto';

const newId = oldId =>
  createHash('sha1')
    .update(Buffer.from(oldId, 'base64'))
    .digest('hex')
    .slice(0, 16);
```

```python
import base64, hashlib

def new_id(old_id: str) -> str:
    return hashlib.sha1(base64.b64decode(old_id)).hexdigest()[:16]
```

A retag still changes a track's id, as it always did. The track also carries
whatever else the plugin API gives it; since JSMusicDB 5 that includes
`artists` (the names of its artists, in order) and, when known, `trackMbid`
(the MusicBrainz release track id).
