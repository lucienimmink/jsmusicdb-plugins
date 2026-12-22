# VU meters

A VU meter for the left and one for the right channel on Now playing, on either
side of the art, or next to each other with smaller album art. Two visualizers:

- **Modern VU meters**: an arc in the accent colour that turns red above 0 VU,
  with a mark that stays at the peak for a moment.
- **Classic VU meters**: an analogue dial with a needle.

Both take 300 ms to follow a change, as a VU meter should.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Modern</th>
    <td align="center"><img src="../../docs/screenshots/vu-meters-light-animated.webp" width="480" alt="Now playing with a modern VU meter on either side of the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/vu-meters-dark-animated.webp" width="480" alt="Now playing with a modern VU meter on either side of the album art, in dark mode" /></td>
  </tr>
  <tr>
    <th>Classic</th>
    <td align="center"><img src="../../docs/screenshots/vu-meters-classic-light-animated.webp" width="480" alt="Now playing with an analogue VU meter with a needle on either side of the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/vu-meters-classic-dark-animated.webp" width="480" alt="Now playing with an analogue VU meter with a needle on either side of the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, as with this plugin, _Visualizer_ below it picks the
one that shows. Visualizers need a window of at least 768 pixels wide. With
large album art the meters get the room beside it: in a square window they get very
small.

## What they read

0 VU is a loudness (RMS) of -10 dB below full scale, where loud modern music
sits. They read the music as it is in the file, before ReplayGain, the
equalizer and the balance. If the needles are in the red too often, or stay too
low, change `REFERENCE_DB` in [levels.js](levels.js).

## What it uses

| Part             | In the code                                                        |
| ---------------- | ------------------------------------------------------------------ |
| The visualizers  | `host.nowPlayingVisualizers.define`; the app shows the chosen one  |
| The sound        | `visualizer.analyser({ channel }).samples()`, for each channel     |
| The frames       | `visualizer.animate`, which only sets `--level` and `--peak`       |
| The dials        | SVG with `host.lit`; CSS turns the needle and fills the arc        |
| Their place      | `--visualizer-art` and `--visualizer-bottom`, with `cqw` and `cqh` |
| Loading it later | `import('./view.js')` when it shows for the first time             |
