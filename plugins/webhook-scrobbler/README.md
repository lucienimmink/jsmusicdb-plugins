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
