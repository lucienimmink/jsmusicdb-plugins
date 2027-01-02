# Own album art

Shows album art and artist photos from an address of your own, before the app looks elsewhere. For art on your own web server, or by way of a Cloudinary account of your own.

Needs JSMusicDB 5.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/own-art-light.webp" width="480" alt="The settings of Own album art: the addresses of album art and of artist photos, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/own-art-dark.webp" width="480" alt="The settings of Own album art: the addresses of album art and of artist photos, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/own-art-light-xs.webp" width="200" alt="The settings of Own album art: the addresses of album art and of artist photos, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/own-art-dark-xs.webp" width="200" alt="The settings of Own album art: the addresses of album art and of artist photos, on a phone, in dark mode" /></td>
  </tr>
</table>

## Settings

In Preferences › Plugins › Own album art. Each is an `https` address with places
in it that are filled in:

| Place      | What it becomes                                                        |
| ---------- | ---------------------------------------------------------------------- |
| `{artist}` | The artist's name                                                      |
| `{album}`  | The album's name                                                       |
| `{mbid}`   | The MusicBrainz ID of the release, or of the artist                    |
| `{size}`   | The width in pixels: 400, 600, 800, 1200 or 1600. You may leave it out |

An address that needs what is not known, such as the `{mbid}` of an album without
one, is not used. Without an image there, the app looks for art as usual.

Examples:

- Your own server: `https://music.example.com/art/{artist}/{album}.jpg`
- The Cover Art Archive, made to size by your own Cloudinary account:
  `https://res.cloudinary.com/your-cloud/image/fetch/f_auto,q_auto,w_{size},h_{size},c_lfill/https://coverartarchive.org/release/{mbid}/front`

## Good to know

- The app keeps the art it found. After you change an address, clear the album
  art in Preferences to have it looked up again.
- The server has to let web apps read its images: it must send the header
  `Access-Control-Allow-Origin`.
