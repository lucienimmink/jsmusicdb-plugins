# Breeze

A skin for JSMusicDB after KDE Plasma. Noto Sans, cool greys, a header bar that stands apart, and thin frames instead of shadows. The accent is that of the album art.

Without album art the accent is the one you chose in your system, if the browser tells it: Firefox does (not on Windows), and so do Chrome and Edge on a computer with JSMusicDB installed as an app. Elsewhere it is Breeze blue. This needs JSMusicDB 5.12; an earlier version shows the skin's own accent.

With JSMusicDB 5.13 the chosen row, the scroll bars, the loading indicator, the motion and the place of the menu follow the system too. The icons are the system's own, see [their licence](ICONS.md). The pages are in a menu at the side on a wide window.

The plugin also has _Breeze Glass_: the same skin with frosted glass, a player that floats and the album art behind the header of an album. The page behind a dialog keeps its colours.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/breeze-light.webp" width="480" alt="An album page with the Breeze skin, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/breeze-dark.webp" width="480" alt="An album page with the Breeze skin, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/breeze-light-xs.webp" width="200" alt="An album on a phone with the Breeze skin, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/breeze-dark-xs.webp" width="200" alt="An album on a phone with the Breeze skin, in dark mode" /></td>
  </tr>
</table>

Turn the plugin on, then choose the skin in Preferences › Appearance, where
_Default_ is the app's own look. It needs JSMusicDB 5.6 or later.

It is only CSS: `skin.css` gives the app's custom properties other values, for
light and dark at once. See
[Skins](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md#skins-hostskins)
to make your own.
