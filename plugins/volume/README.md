# Volume

A volume slider with a mute button on Now playing: for this device, and for
the TV or speaker the music plays on, if that allows it.

Needs JSMusicDB 5.10, the first that lets a plugin set the volume.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/volume-light.webp" width="480" alt="A volume slider with a mute button over the album art of Now playing, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/volume-dark.webp" width="480" alt="A volume slider with a mute button over the album art of Now playing, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/volume-light-xs.webp" width="200" alt="A volume slider with a mute button over the album art of Now playing on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/volume-dark-xs.webp" width="200" alt="A volume slider with a mute button over the album art of Now playing on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

Choose _Volume_ on Now playing to show or hide the slider. The app remembers on
the device that it is on.

On the player, on the other pages, _Volume_ opens the slider at its button, from
JSMusicDB 5.14. An earlier version goes to Now playing with it.

- **On this device** the slider sets the volume of the music, not that of the
  device. The plugin keeps it for the next time. At 100% the sound is as it
  is without the plugin; turn the plugin off, and it is 100% again.
- **On a TV or speaker** it is the volume of that device, whose name is below
  the slider. It also follows its own remote.

From JSMusicDB 5.11 it opens over another plugin's panel, such as the lyrics.
In 5.10 it takes its place.

## Where it does not work

The button is not there when the volume cannot be changed:

- on a TV or speaker that leaves the volume to its own remote;
- on another JSMusicDB, and on [a player with a DAC](../../player/), which
  gets the music without a change to the sound.

On a device that cannot be muted, only the slider is there.

## What it uses

| Part              | In the code                                                  |
| ----------------- | ------------------------------------------------------------ |
| The slider        | `host.nowPlayingOverlays.define`; the app draws its button   |
| When it is of use | `host.volume.available`, `host.nowPlayingOverlays.setHidden` |
| The volume        | `host.volume`                                                |
| The other device  | `host.player.target`                                         |
| What it keeps     | `host.storage`                                               |
