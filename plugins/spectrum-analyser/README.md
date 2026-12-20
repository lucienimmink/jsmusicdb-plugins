# Spectrum analyser

The spectrum of the music, behind the art on Now playing. Two visualizers:

- **Spectrum**: 60 bars in the accent colour, six to an octave. The higher a
  bar, the more solid its colour.
- **Classic LEDs**: 40 columns of LEDs, four to an octave: green, then yellow,
  then red.

Both go from 20 Hz to 20 kHz. Peaks hang for half a second and then fall.

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer. Until then both were part of the app.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, as with this plugin, _Visualizer_ below it picks the
one that shows. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

The colours and the size of the LEDs are custom properties in
[styles.js](styles.js): `--led-low`, `--led-mid`, `--led-high`, `--led-unlit`,
`--led-size` and `--led-gap`.

## What it uses

| Part             | In the code                                                          |
| ---------------- | -------------------------------------------------------------------- |
| The visualizers  | `host.nowPlayingVisualizers.define`; the app shows the chosen one    |
| The sound        | `visualizer.analyser().frequencies()`, put into bands in `bands.js`  |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for size and colours |
| The LEDs' look   | A CSS `mask` over whole bars, so the canvas only draws rectangles    |
| Loading it later | `import('./view.js')` when it shows for the first time               |
