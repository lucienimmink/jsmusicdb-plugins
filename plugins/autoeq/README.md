# AutoEQ

Finds your headphones or earphones in the list of [AutoEQ](https://github.com/jaakkopasanen/AutoEq) and sets the equalizer to correct them.

Needs JSMusicDB 4.11 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/autoeq-light.webp" width="480" alt="Searching for headphones in the list of AutoEQ, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/autoeq-dark.webp" width="480" alt="Searching for headphones in the list of AutoEQ, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/autoeq-light-xs.webp" width="200" alt="Searching for headphones in the list of AutoEQ, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/autoeq-dark-xs.webp" width="200" alt="Searching for headphones in the list of AutoEQ, on a phone, in dark mode" /></td>
  </tr>
</table>

## How to use it

1. Open Preferences › Plugins › AutoEQ › Headphones.
2. Search for yours. Many are there more than once, measured by different people.
   They are in AutoEQ's order.
3. Choose _Use_. The correction becomes a preset of the equalizer, and plays.

Choose others to replace it, or _Remove_ to delete the preset. You can compare it
with Flat in Preferences › Playback › Equalizer.

## How it works

The list and the corrections come from AutoEQ's repository on GitHub, when you
open the page and choose headphones. The list is kept on this device for a month.
`host.equalizer.parse` reads the correction, and `savePreset` keeps it.
