# Pleroma

Shows what you play on your profile on a [Pleroma](https://pleroma.social) server, and can show your last listens on the home page.

Needs JSMusicDB 5.16 or newer.

> **New, and not yet tried with a real Pleroma account.** Does something not work? Please
> [open an issue](https://github.com/lucienimmink/jsmusicdb-plugins/issues).

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/pleroma-light.webp" width="480" alt="The form that links an account on a Pleroma server, in Preferences › Accounts, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/pleroma-dark.webp" width="480" alt="The form that links an account on a Pleroma server, in Preferences › Accounts, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/pleroma-light-xs.webp" width="200" alt="The form that links an account on a Pleroma server, in Preferences › Accounts, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/pleroma-dark-xs.webp" width="200" alt="The form that links an account on a Pleroma server, in Preferences › Accounts, on a phone, in dark mode" /></td>
  </tr>
</table>

## Linking your account

In Preferences › Accounts, choose _Link_ next to Pleroma and fill in the address of your
server. Open the link to your server and allow JSMusicDB there. The server shows a
code: fill that in. JSMusicDB never sees your password, and keeps the key that your
server gives, on this device.

Only Pleroma takes scrobbles. Mastodon, Akkoma and other servers of the fediverse do
not.

## How it works

Pleroma gives a play the time at which it is sent. A play that your server does not take
is kept for an hour at most, as it would be at a wrong time after that. That is also
why _Manual scrobbling_ does not hold back plays for Pleroma.

Pleroma does not know hearts, or what plays now.
