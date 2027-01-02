# Pano Scrobbler

Leaves scrobbling to [Pano Scrobbler](https://github.com/kawaiiDango/pano-scrobbler) on the devices where it runs, so nothing is scrobbled twice.

Needs JSMusicDB 5.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/pano-scrobbler-light.webp" width="480" alt="The settings of Pano Scrobbler in Preferences › Plugins, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/pano-scrobbler-dark.webp" width="480" alt="The settings of Pano Scrobbler in Preferences › Plugins, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/pano-scrobbler-light-xs.webp" width="200" alt="The settings of Pano Scrobbler in Preferences › Plugins, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/pano-scrobbler-dark-xs.webp" width="200" alt="The settings of Pano Scrobbler in Preferences › Plugins, on a phone, in dark mode" /></td>
  </tr>
</table>

Pano Scrobbler is an app for Android, Windows and Linux. It scrobbles what any app
plays, to more services than JSMusicDB has plugins for. It hears JSMusicDB too, as it
hears everything the system shows controls for.

## Setting it up

1. In Pano Scrobbler, turn on scrobbling for the browser, or for JSMusicDB when you
   installed it.
2. In Preferences › Plugins › Pano Scrobbler, turn on _Pano Scrobbler runs on this
   device_. Do this on each device where it runs.

| Setting                            | Default | What it does                                         |
| ---------------------------------- | ------- | ---------------------------------------------------- |
| Pano Scrobbler runs on this device | Off     | JSMusicDB no longer scrobbles what plays here        |
| Leave … to Pano Scrobbler          | On      | Turn off for a service that is not set up over there |

There is a switch for each service that is linked in JSMusicDB. Nothing has to be linked
in JSMusicDB to scrobble with Pano Scrobbler.

## What JSMusicDB still does

- **Hearts** still go to the services that are linked in JSMusicDB.
- **Your last listens** still show on the home page.
- **What plays on another device**, such as a TV or a speaker, is still scrobbled by
  JSMusicDB: Pano Scrobbler does not hear that.

Pano Scrobbler gets the names of the title, the artist and the album, and the length.
On Windows, the name of the album needs a browser on Chromium 150 or newer.

## How it works

The plugin answers `host.scrobbling.handOver` with the services to leave alone. It does
not talk to Pano Scrobbler, and cannot see whether it runs.
