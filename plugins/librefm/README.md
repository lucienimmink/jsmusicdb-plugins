# Libre.fm

Scrobbles what you play to [Libre.fm](https://libre.fm), the free network that works like Last.fm, tells it what plays now, keeps your hearts there and can show your last listens on the home page.

Needs JSMusicDB 5.16 or newer.

> **New, and not yet tried with a real Libre.fm account.** Does something not work? Please
> [open an issue](https://github.com/lucienimmink/jsmusicdb-plugins/issues).

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/librefm-light.webp" width="480" alt="The second step of linking a Libre.fm account, in Preferences › Accounts, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/librefm-dark.webp" width="480" alt="The second step of linking a Libre.fm account, in Preferences › Accounts, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/librefm-light-xs.webp" width="200" alt="The second step of linking a Libre.fm account, in Preferences › Accounts, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/librefm-dark-xs.webp" width="200" alt="The second step of linking a Libre.fm account, in Preferences › Accounts, on a phone, in dark mode" /></td>
  </tr>
</table>

## Linking your account

In Preferences › Accounts, choose _Link_ next to Libre.fm, and _Continue_. Open the
link to Libre.fm, sign in and allow JSMusicDB there. Then go back to JSMusicDB and
choose _I have allowed it_. JSMusicDB never sees your password, and keeps the key
that Libre.fm gives, on this device.

## How it works

Libre.fm speaks the language of the Last.fm API at `https://libre.fm/2.0/`. It asks for
a key and a signature but takes any of 32 characters, so the plugin calls it by itself.

What Libre.fm does not take is kept and sent later. The heart in the player does not
show what you loved on Libre.fm before.
