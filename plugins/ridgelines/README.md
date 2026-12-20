# Ridgelines

The last five seconds of the music on Now playing, as a landscape of lines, like
the pulsar on the cover of _Unknown Pleasures_. The newest line is in front, at
the bottom; the others move away behind it.

Low notes are in the middle, or at the sides of large album art, and high ones at
the edges of the window: the left channel to the left, the right one to the right.
It stands still while the music is paused.

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Ridgelines_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

In [view.js](view.js): `LINES` is how many lines there are, `LINE_MS` how fast
they move away and `PEAK` how high they get. The colour is in
[styles.js](styles.js).

## What it uses

| Part             | In the code                                                                    |
| ---------------- | ------------------------------------------------------------------------------ |
| The sound        | `visualizer.analyser({ channel }).frequencies()`, put into bands in `bands.js` |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for size and colour            |
| Hiding lines     | Filling under a line with `destination-out`, which leaves the page visible     |
| Pausing          | `host.player.state`: the lines only move while it is `playing`                 |
| Its place        | `--visualizer-art`, measured with an element of that width                     |
| Loading it later | `import('./view.js')` when it shows for the first time                         |
