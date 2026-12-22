# Oscilloscope

The waveform of the music on Now playing: a glowing line in the accent colour,
with an afterglow like that of an old screen. It shows 2048 samples at a time,
about 45 ms of sound. Each time it starts where the wave comes up before its
biggest hill, so that a steady tone stands still.

With large album art the middle of the line is behind it.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/oscilloscope-light-animated.webp" width="480" alt="Now playing with the waveform of the music as a glowing line behind the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/oscilloscope-dark-animated.webp" width="480" alt="Now playing with the waveform of the music as a glowing line behind the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Oscilloscope_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

In [view.js](view.js): `AFTERGLOW_MS` is how long a line glows on, and `SCALE`
how high the waves are. The colour is in [styles.js](styles.js).

## What it uses

| Part             | In the code                                                         |
| ---------------- | ------------------------------------------------------------------- |
| The sound        | `visualizer.analyser().samples()`                                   |
| Standing still   | `triggerAt` in `trigger.js`                                         |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for size and colour |
| Loading it later | `import('./view.js')` when it shows for the first time              |
