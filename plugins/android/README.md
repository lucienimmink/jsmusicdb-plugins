# Android

A skin for JSMusicDB after Android, with a style for four of Google's designs:

| Style                                                                   | Its look                                                                                                                                                 |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Material 3 Expressive (Android 16)](#material-3-expressive-android-16) | Every surface takes a little of the colour of the album art. Corners are large, titles are bold, what floats is frosted glass, and motion is on springs. |
| [Material You (Android 12)](#material-you-android-12)                   | Android 12 to 15: the same colours, with calmer type, solid surfaces and motion that does not bounce.                                                    |
| [Material Design (Android 5)](#material-design-android-5)               | Android 5 to 11: paper with shadows on grey, an app bar in the colour of the album art, square corners, and capitals on buttons and tabs.                |
| [Holo (Android 4)](#holo-android-4)                                     | Near black or pale grey, with thin lines, light in blue and flat square controls.                                                                        |

Turn the plugin on, choose _Android_ in Preferences › Appearance, and then its
_Style_ below that. It needs JSMusicDB 6.0 or later.

The accent is that of the album art. Without album art it is the one you chose in
your system, if the browser tells it: Firefox does (not on Windows), and so do
Chrome and Edge on a computer with JSMusicDB installed as an app. Elsewhere, and always with Material Design and Holo, it is the style's own: purple, indigo or the blue of Holo.

The chosen row, the scroll bars, the loading indicator, the motion and the place
of the menu follow the system too. The pages are in a rail at the side on a wide window, and in tabs at the top with Material Design and Holo.
The icons are Google's Material Symbols in every style, see [their licence](ICONS.md).

## In place of Material 3 Expressive

Before JSMusicDB 6.0 this skin was a plugin called Material 3 Expressive, with only the style
_Material 3 Expressive (Android 16)_. Install this one and remove that. Devices that had chosen it
then get this skin in the same style by themselves. Material 3 Expressive gets no new versions.

## Screenshots

### Material 3 Expressive (Android 16)

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/material-3-expressive-light.webp" width="480" alt="An album page with the Material 3 Expressive (Android 16) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-3-expressive-dark.webp" width="480" alt="An album page with the Material 3 Expressive (Android 16) style, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/material-3-expressive-light-xs.webp" width="200" alt="An album on a phone with the Material 3 Expressive (Android 16) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-3-expressive-dark-xs.webp" width="200" alt="An album on a phone with the Material 3 Expressive (Android 16) style, in dark mode" /></td>
  </tr>
</table>

### Material You (Android 12)

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/material-you-light.webp" width="480" alt="An album page with the Material You (Android 12) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-you-dark.webp" width="480" alt="An album page with the Material You (Android 12) style, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/material-you-light-xs.webp" width="200" alt="An album on a phone with the Material You (Android 12) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-you-dark-xs.webp" width="200" alt="An album on a phone with the Material You (Android 12) style, in dark mode" /></td>
  </tr>
</table>

### Material Design (Android 5)

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/material-light.webp" width="480" alt="An album page with the Material Design (Android 5) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-dark.webp" width="480" alt="An album page with the Material Design (Android 5) style, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/material-light-xs.webp" width="200" alt="An album on a phone with the Material Design (Android 5) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/material-dark-xs.webp" width="200" alt="An album on a phone with the Material Design (Android 5) style, in dark mode" /></td>
  </tr>
</table>

### Holo (Android 4)

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/holo-light.webp" width="480" alt="An album page with the Holo (Android 4) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/holo-dark.webp" width="480" alt="An album page with the Holo (Android 4) style, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/holo-light-xs.webp" width="200" alt="An album on a phone with the Holo (Android 4) style, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/holo-dark-xs.webp" width="200" alt="An album on a phone with the Holo (Android 4) style, in dark mode" /></td>
  </tr>
</table>

It is only CSS: each style gives the app's custom properties other values, for
light and dark at once. See
[Skins](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md#skins-hostskins)
to make your own.
