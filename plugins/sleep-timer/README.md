# Sleep timer

A Now playing button that stops the music after a while, or at the end of the track. It fades out first.

Needs JSMusicDB 5.9 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/sleep-timer-light.webp" width="480" alt="The dialog of the sleep timer on Now playing, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/sleep-timer-dark.webp" width="480" alt="The dialog of the sleep timer on Now playing, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/sleep-timer-light-xs.webp" width="200" alt="The dialog of the sleep timer on Now playing, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/sleep-timer-dark-xs.webp" width="200" alt="The dialog of the sleep timer on Now playing, on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

Choose the moon on Now playing, and then 15, 30, 45, 60 or 90 minutes, or _End of
the track_. Choose it again to see how long the music still plays, or to turn the
timer off. If you skip to another track, _End of the track_ is about that one.

The timer runs in the app: the app has to stay open. It is in the menu of the
[Mini player](../mini-player/) too.

## Settings

_Fade out_, on by default, turns the volume down in the last 20 seconds, where the
volume can be changed. After the music has stopped it is as it was.

## How it works

| File                 | What it does                                                  |
| -------------------- | ------------------------------------------------------------- |
| [index.js](index.js) | The button and its dialog                                     |
| [timer.js](timer.js) | Waits, fades with `host.volume` and stops with `player.pause` |
