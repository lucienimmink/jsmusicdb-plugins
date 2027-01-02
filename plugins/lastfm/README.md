# Last.fm

Scrobbles what you play to [Last.fm](https://www.last.fm), tells it what plays now, keeps your hearts there and shows your last listens on the home page.

Needs JSMusicDB 5.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/lastfm-light.webp" width="480" alt="The form that links a Last.fm account, in Preferences › Accounts, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lastfm-dark.webp" width="480" alt="The form that links a Last.fm account, in Preferences › Accounts, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/lastfm-light-xs.webp" width="200" alt="The form that links a Last.fm account, in Preferences › Accounts, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/lastfm-dark-xs.webp" width="200" alt="The form that links a Last.fm account, in Preferences › Accounts, on a phone, in dark mode" /></td>
  </tr>
</table>

## Linking your account

In Preferences › Accounts, choose _Link_ next to Last.fm and sign in with your user
name and password. Your password only goes to Last.fm. JSMusicDB keeps the key that
Last.fm gives, on this device.

Was your account linked before JSMusicDB 5.16? It still is: install the plugin and
turn it on. What you played in between was kept, and is sent then.

## How it works

JSMusicDB itself decides when a play counts: a track longer than 30 seconds, after
half its length or four minutes. What Last.fm does not take is kept and sent later,
for up to 14 days, as Last.fm ignores older plays.

Hearts go under the artist of the album, and plays under the artist of the track.

The calls are signed by JSMusicDB with `host.lastfm.call`, which needs
`lastfm:sign` in `permissions`: a plugin never sees the app's key and secret. A
build of JSMusicDB without a Last.fm key cannot link an account.
