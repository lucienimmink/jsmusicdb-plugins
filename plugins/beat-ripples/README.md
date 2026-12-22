# Beat ripples

A ring on Now playing for every beat: it starts at the sides of the art, or in the
middle with smaller album art, and gets larger and fainter. The stronger the
beat, the thicker the ring.

A beat is when there is suddenly more bass than in the last second or so. That
works for music with a clear kick drum or bass; classical and ambient music may
show few rings, or rings in odd places.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/beat-ripples-light-animated.webp" width="480" alt="Now playing with rings going out from the sides of the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/beat-ripples-dark-animated.webp" width="480" alt="Now playing with rings going out from the sides of the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Beat ripples_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

In [view.js](view.js), `RING_MS` is how long a ring is on its way. With too many or
too few rings, change `ABOVE_USUAL` in [beats.js](beats.js): how many times the
usual bass a beat has. The colour is in [styles.js](styles.js).

## What it uses

| Part             | In the code                                                                         |
| ---------------- | ----------------------------------------------------------------------------------- |
| The sound        | `visualizer.analyser().frequencies()`, in which `beats.js` finds the beats          |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for size and colour                 |
| Coming to rest   | `draw` returns `false` once the last ring is gone                                   |
| Its place        | `--visualizer-art` and `--visualizer-bottom`, measured with an element of that size |
| Loading it later | `import('./view.js')` when it shows for the first time                              |
