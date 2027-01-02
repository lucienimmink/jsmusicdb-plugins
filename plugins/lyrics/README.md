# Lyrics

The lyrics of the playing track, over the art on Now playing. When they are
timed, the line being sung is marked and the text follows the music.

Needs JSMusicDB 4.16, the first that draws the panel around an overlay.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/lyrics-light-animated.webp" width="480" alt="Lyrics over the blurred album art of Now playing, with the line being sung marked, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lyrics-dark-animated.webp" width="480" alt="Lyrics over the blurred album art of Now playing, with the line being sung marked, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/lyrics-light-xs-animated.webp" width="200" alt="Lyrics over the blurred album art of Now playing, with the line being sung marked on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lyrics-dark-xs-animated.webp" width="200" alt="Lyrics over the blurred album art of Now playing, with the line being sung marked on a phone, in dark mode" /></td>
  </tr>
</table>

The lyrics are made up: [screenshots.mjs](screenshots.mjs) gives them in
place of LRCLIB.

## How to use it

Choose _Lyrics_ on Now playing to show or hide them. The button on the player
bar, on wide screens, opens Now playing with the lyrics. The app remembers on
the device that they are on. From JSMusicDB 6.0 on they are in a window
with a title bar and a close button, in the look of your skin.

The [Mini player](../mini-player/) can show them too, in its own window.

With timed lyrics:

- Choose a line to go there in the track.
- Scroll to read ahead. After five seconds the text follows the music again.
- Three dots fill up during a pause of five seconds or more.

## Where the lyrics come from

[LRCLIB](https://lrclib.net), a free database of lyrics that its users send in.
The plugin only asks while the lyrics show, on Now playing or in the mini player. It then sends the artist, title,
album and length of the track. With the lyrics off, nothing is sent.

A track that LRCLIB does not know under its album is asked for once more
without it. The length has to match within about two seconds, so a live version
does not get the timings of the studio version.

The last 500 tracks' lyrics are kept on the device, so they show at once and
also offline. That a track has none is kept for a week.

## Settings

| Setting                        | Default | What it does                                                            |
| ------------------------------ | ------- | ----------------------------------------------------------------------- |
| Follow along with timed lyrics | On      | Off shows the text to scroll through yourself                           |
| Text size                      | 24      | 12 to 48                                                                |
| Smallest text size             | 18      | 8 to 48; the lines furthest from the current one, while following along |
| Timing offset                  | 0       | In milliseconds; higher shows each line later, for every track          |

## What it uses

| Part            | In the code                                                         |
| --------------- | ------------------------------------------------------------------- |
| The overlay     | `host.nowPlayingOverlays.define`; the app draws its button          |
| Keeping time    | `host.player.currentTime()`, with one timer for the next line       |
| Going to a line | `host.player.seek` and the `seek` event                             |
| What it keeps   | `host.storage`                                                      |
| The network     | `fetch` to LRCLIB, with a signal that aborts when the track changes |

The design is in [docs/plugins/lyrics.md](../../docs/plugins/lyrics.md).
