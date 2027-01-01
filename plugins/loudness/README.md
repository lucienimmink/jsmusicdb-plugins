# Loudness

A Now playing button that turns a loudness curve on and off: more bass and
treble, as the loudness button on an amplifier, for listening quietly. An
example of the equalizer API, `host.equalizer`.

Needs JSMusicDB 4.10, the first with the equalizer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/loudness-equalizer-light.webp" width="480" alt="The equalizer in Preferences › Playback with the Loudness preset of the plugin: a low shelf and a high shelf, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/loudness-equalizer-dark.webp" width="480" alt="The equalizer in Preferences › Playback with the Loudness preset of the plugin: a low shelf and a high shelf, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/loudness-equalizer-light-xs.webp" width="200" alt="The Loudness preset in the equalizer on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/loudness-equalizer-dark-xs.webp" width="200" alt="The Loudness preset in the equalizer on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

Choose _Loudness_ on Now playing, or in the menu of the [Mini player](../mini-player/):

- **On:** the plugin saves its preset, _Loudness_, the first time, and
  plays it with the equalizer on. A low shelf at 100 Hz adds 6 dB and a high
  shelf at 10 kHz adds 3 dB; the automatic preamp keeps it from clipping.
- **Off:** the preset that played before comes back, or the equalizer turns
  off when it was off.

The preset shows in Preferences › Playback › Equalizer, marked as made by
the plugin. You can change its bands there. Deleted, it is saved again the
next time you turn loudness on.

## What it uses

| Part                 | In the code                                               |
| -------------------- | --------------------------------------------------------- |
| A Now playing button | `host.nowPlayingActions.define`                           |
| The equalizer        | `host.equalizer`, with `equalizer:write` in `permissions` |
| Storage              | `host.storage`: its preset's id and the preset before it  |
| A notification       | `host.notify`, when loudness turns on or off              |
