# Tape reels

The track on tape, on Now playing: a full reel on one side of the art and an
empty one on the other, or next to each other with smaller album art. The tape
goes from left to right as the track plays, so the reels show how far it is.
A reel turns faster the less tape it has, as on a real recorder. The reels stop
when you pause, and seeking winds the tape.

The reels are as high as the page: the controls are over their lower part, and
large album art is over their inner side.

It follows the track's time, not its sound.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/tape-reels-light-animated.webp" width="480" alt="Now playing with a tape reel on either side of the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/tape-reels-dark-animated.webp" width="480" alt="Now playing with a tape reel on either side of the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Tape reels_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

The colours of the tape and the reels are custom properties in
[styles.js](styles.js): `--tape`, `--metal` and `--metal-dark`. How fast the
tape runs is `SPEED` in [tape.js](tape.js).

## What it uses

| Part             | In the code                                                  |
| ---------------- | ------------------------------------------------------------ |
| The time         | `host.player` `currentTime()` and `currentTrack().duration`  |
| The frames       | `visualizer.animate`, while `host.player.state` is `playing` |
| While paused     | `host.player.on('seek')` and `on('track-change')`            |
| The reels        | SVG with `host.lit`                                          |
| Their place      | `cqw` and `cqh`                                              |
| Loading it later | `import('./view.js')` when it shows for the first time       |
