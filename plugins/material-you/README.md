# Material 3 Expressive

A skin for JSMusicDB after Google's Material 3 Expressive, the design of Android since 16 QPR1. Every surface takes a little of the colour of the album art. Corners are large, titles are bold, what floats is frosted glass, and motion is on springs.

The chosen row, the scroll bars, the loading indicator, the motion and the place of the menu follow the system too. The icons are the system's own, see [their licence](ICONS.md). The pages are in a rail at the side on a wide window.

Without album art that colour is the accent you chose in your system, if the browser tells it: Firefox does (not on Windows), and so do Chrome and Edge on a computer with JSMusicDB installed as an app. Elsewhere it is Material's purple.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/material-you-light.webp" width="480" alt="An album page with the Material 3 Expressive skin, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-you-dark.webp" width="480" alt="An album page with the Material 3 Expressive skin, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/material-you-light-xs.webp" width="200" alt="An album on a phone with the Material 3 Expressive skin, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-you-dark-xs.webp" width="200" alt="An album on a phone with the Material 3 Expressive skin, in dark mode" /></td>
  </tr>
</table>

Turn the plugin on, then choose the skin in Preferences › Appearance, where
_Default_ is the app's own look. It needs JSMusicDB 5.9 or later.

It is only CSS: `skin.css` gives the app's custom properties other values, for
light and dark at once. See
[Skins](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md#skins-hostskins)
to make your own.

Up to 1.5 this plugin was called Material You, after the design before this one,
and had skins after that too. Its `id` is still `material-you`, so it updates
itself, and who had chosen _Material You_ has this skin now.
