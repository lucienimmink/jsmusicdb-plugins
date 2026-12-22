# Spectrum analyser

The spectrum of the music, behind the art on Now playing. Three visualizers:

- **Spectrum**: 60 bars in the accent colour, six to an octave. The higher a
  bar, the more solid its colour.
- **Classic LEDs**: 40 columns of LEDs, four to an octave: green, then yellow,
  then red.
- **Stereo spectrogram**: the last eight seconds, streaming out from the art:
  the left channel to the left, the right channel to the right. Low notes are at
  the bottom, and the louder a sound, the more solid the accent colour. It
  stands still while the music is paused.

All go from 20 Hz to 20 kHz. The peaks of the bars and LEDs hang for half a
second and then fall.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Spectrum</th>
    <td align="center"><img src="../../docs/screenshots/spectrum-light-animated.webp" width="480" alt="Now playing with the spectrum as bars in the accent colour above small album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/spectrum-dark-animated.webp" width="480" alt="Now playing with the spectrum as bars in the accent colour above small album art, in dark mode" /></td>
  </tr>
  <tr>
    <th>Classic LEDs</th>
    <td align="center"><img src="../../docs/screenshots/spectrum-leds-light-animated.webp" width="480" alt="Now playing with the spectrum as green, yellow and red LEDs behind the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/spectrum-leds-dark-animated.webp" width="480" alt="Now playing with the spectrum as green, yellow and red LEDs behind the album art, in dark mode" /></td>
  </tr>
  <tr>
    <th>Stereo spectrogram</th>
    <td align="center"><img src="../../docs/screenshots/spectrogram-light-animated.webp" width="480" alt="Now playing with the last seconds of the left and the right channel streaming out from the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/spectrogram-dark-animated.webp" width="480" alt="Now playing with the last seconds of the left and the right channel streaming out from the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer. Until then the bars and the LEDs were part of the
app.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, as with this plugin, _Visualizer_ below it picks the
one that shows. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

The colours and the size of the LEDs are custom properties in
[styles.js](styles.js): `--led-low`, `--led-mid`, `--led-high`, `--led-unlit`,
`--led-size` and `--led-gap`. How many seconds the spectrogram shows is
`HISTORY_MS` in [spectrogram.js](spectrogram.js).

## What it uses

| Part             | In the code                                                           |
| ---------------- | --------------------------------------------------------------------- |
| The visualizers  | `host.nowPlayingVisualizers.define`; the app shows the chosen one     |
| The sound        | `visualizer.analyser().frequencies()`, put into bands in `bands.js`   |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for size and colours  |
| The LEDs' look   | A CSS `mask` over whole bars, so the canvas only draws rectangles     |
| The channels     | `visualizer.analyser({ channel })`, for the spectrogram               |
| Pausing          | `host.player.state`: the spectrogram only moves while it is `playing` |
| Loading it later | `import()` of what draws it, when it shows for the first time         |
