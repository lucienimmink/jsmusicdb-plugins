# Note wheel

The notes that sound, on Now playing: a wheel of the twelve from C to B, clockwise
from the top, in which each lights up as it plays, whatever its octave. Half of the
wheel is on either side of the art; with smaller album art they are one wheel. It
is as high as the page: the notes at the bottom shine through the glass of the
controls.

It shows what is in the sound, and that is more than what the musicians play:
overtones light up as well, and so do some drums. It expects an A of 440 Hz;
music that is tuned a quarter tone off lights up the wrong notes.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/note-wheel-light-animated.webp" width="480" alt="Now playing with a wheel of the twelve notes, half on either side of the album art, the notes that sound lit up, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/note-wheel-dark-animated.webp" width="480" alt="Now playing with a wheel of the twelve notes, half on either side of the album art, the notes that sound lit up, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Note wheel_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

The colours are in [styles.js](styles.js). Which sounds count as notes is in
[notes.js](notes.js): `REACH_DB` is how much softer than the loudest one they may
be, and `RELEASE_MS` how slowly they fade.

## What it uses

| Part             | In the code                                                                   |
| ---------------- | ----------------------------------------------------------------------------- |
| The sound        | `visualizer.analyser().frequencies()`, whose peaks become notes in `notes.js` |
| The frames       | `visualizer.animate`, which only sets `--level` on each note                  |
| The wheel        | SVG with `host.lit`; CSS lights it up                                         |
| Its place        | `--visualizer-art`, with `cqw` and `cqh`                                      |
| Loading it later | `import('./view.js')` when it shows for the first time                        |
