# Mini player

A small player in a window that stays on top of your other apps: the album art,
the track, a bar to seek with, and previous, play and next. Around the art is the
visualizer you chose, of whichever plugin. With the [Lyrics](../lyrics/) plugin it
can show the lyrics instead.

Needs JSMusicDB 6.0 or newer, on a computer with Chrome, Edge or Firefox.
Phones and Safari do not have such windows: the button is not there.

<table>
  <tr>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <td align="center"><img src="../../docs/screenshots/mini-player-light.webp" width="480" alt="The mini player in light mode: with the spectrum analyser and the menu open, with the lyrics, and low, with only the art, the track and the buttons" /></td>
    <td align="center"><img src="../../docs/screenshots/mini-player-dark.webp" width="480" alt="The mini player in dark mode: with the oscilloscope and the menu open, with the lyrics, and low, with only the art, the track and the buttons" /></td>
  </tr>
</table>

## How to use it

Choose _Mini player_ on Now playing. Choose it again, or close the window, to put
it away. It also closes with JSMusicDB.

Drag the window to where you want it, and to the size you like:

- **High**: the art with the visualizer around it, and the rest below.
  With _Smaller album art_ on in Preferences › Appearance, as on Now playing, the
  visualizer has all the room at the top. The art is small below it, beside the
  track, and in a wide window the buttons are beside them too.
- **Low**: the art beside the rest, without the visualizer.
- **Very low or narrow**: the track and the buttons.

In a high window, what your other plugins add to Now playing is there too: in a menu,
or as a button when it is one thing. The right mouse button opens the menu too, in
place of the browser's own; with Shift you get that one. For example:

- **[Lyrics](../lyrics/)** come in place of the visualizer, in a window with a title
  bar as on Now playing. They go with its close button or the same item. They follow the music, and a click on a line goes there in the track. The
  device remembers that they show. Meanwhile that plugin looks them up at
  lrclib.net.
- **[Volume](../volume/)** opens its slider.
- **[Sleep timer](../sleep-timer/)** opens its choices, in the mini player itself.

Click the art or the title to bring JSMusicDB itself to the front, on Now playing, also
when it is minimized. The mini player stays open. _Open JSMusicDB_ in the menu does the
same.

It has the skin, the theme and the accent colour of the app. With a skin that
has frosted glass, the bar floats over the blurred album art, as on Now playing.

## Settings

_Show the visualizer_ is on by default. Turn it off for only the art; the window
then opens low. You choose which visualizer it is in Preferences › Appearance.

When the music plays on [a player with a DAC](../../player/), the app downloads it a
second time for the visualizer, as it does for the one on Now playing. Following
another device, or playing on a TV or speaker, there is no sound to show: the
visualizer stays still.

## What it uses

| Part           | In the code                                                     |
| -------------- | --------------------------------------------------------------- |
| The button     | `host.nowPlayingActions`, hidden without `floatingWindow`       |
| The window     | `host.floatingWindow.open`, and `showApp` to go to the app      |
| The art        | `host.player.art` and its event `art-change`                    |
| The visualizer | `host.nowPlayingVisualizers.show`, which shows another plugin's |
| Other plugins  | `host.nowPlayingMenu.show`, the app's own menu                  |
| The lyrics     | `host.nowPlayingOverlays.list` and `show`                       |
| The buttons    | `host.player`, with the app's styles `.controls` and `.btn`     |
| The seek bar   | `host.player.showSeekBar`, which shows the app's own            |
