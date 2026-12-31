# Forgotten albums

Albums in your collection that you once played a lot, and not in the last year, on the home page. Others every day.

Needs JSMusicDB 4.11 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/forgotten-albums-light.webp" width="480" alt="Forgotten albums on the home page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/forgotten-albums-dark.webp" width="480" alt="Forgotten albums on the home page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/forgotten-albums-light-xs.webp" width="200" alt="Forgotten albums on the home page, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/forgotten-albums-dark-xs.webp" width="200" alt="Forgotten albums on the home page, on a phone, in dark mode" /></td>
  </tr>
</table>

It needs a linked Last.fm or ListenBrainz account; with both, it reads Last.fm.

## Settings

In Preferences › Plugins › Forgotten albums.

| Setting      | Default |                              |
| ------------ | ------- | ---------------------------- |
| Albums       | 4       | How many to show             |
| Fewest plays | 20      | How often you once played it |

## How it works

[forgotten.js](forgotten.js) takes your 1000 most played albums of all time, and
leaves out those among your most played of the last year. What is left and in your
collection takes turns. The rankings are read again after a week.
