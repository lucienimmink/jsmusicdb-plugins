# Aurora

Northern lights on Now playing: three slow curtains of light, in the accent colour
and two next to it. The bass, the middle and the treble each light up one of them.
The bass also makes them sway and the treble makes them shimmer. In silence a
faint glow stays, and nothing moves.

It is a background to look at, not a meter: it follows the music slowly.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/aurora-light-animated.webp" width="480" alt="Now playing with curtains of northern light in green and blue on either side of the album art, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/aurora-dark-animated.webp" width="480" alt="Now playing with curtains of northern light in green and blue on either side of the album art, in dark mode" /></td>
  </tr>
</table>

Needs JSMusicDB 4.15, the first with visualizers as plugins, and a server whose
API spec is 6.4 or newer.

## How to use it

Turn on _Visualisation_ in Preferences › Appearance. With more than one
visualizer to choose from, _Visualizer_ below it picks the one that shows:
_Aurora_. Visualizers need a window of at least 768 pixels wide.

## Changing how it looks

The colours are in [styles.js](styles.js). How the curtains move is in
[curtains.js](curtains.js): `curtainAt` is their shape, and `ATTACK_MS` and
`RELEASE_MS` how fast they follow the music.

## What it uses

| Part             | In the code                                                     |
| ---------------- | --------------------------------------------------------------- |
| The sound        | `visualizer.analyser().frequencies()`, in three parts           |
| The frames       | `visualizer.animate`: `draw` per frame, `style` for the colours |
| The softness     | A small canvas that CSS makes as large as the window            |
| The colours      | `oklch(from var(--primary) …)`, read with `getComputedStyle`    |
| Loading it later | `import('./view.js')` when it shows for the first time          |
