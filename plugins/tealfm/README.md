# teal.fm

Scrobbles what you play to [teal.fm](https://teal.fm), in your own account of the Atmosphere, such as a Bluesky account, shows there what plays now and can show your last listens on the home page.

Needs JSMusicDB 5.16 or newer.

> **New, and not yet tried with a real teal.fm account.** Does something not work? Please
> [open an issue](https://github.com/lucienimmink/jsmusicdb-plugins/issues).

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/tealfm-light.webp" width="480" alt="The form that links an account for teal.fm, in Preferences › Accounts, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/tealfm-dark.webp" width="480" alt="The form that links an account for teal.fm, in Preferences › Accounts, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/tealfm-light-xs.webp" width="200" alt="The form that links an account for teal.fm, in Preferences › Accounts, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/tealfm-dark-xs.webp" width="200" alt="The form that links an account for teal.fm, in Preferences › Accounts, on a phone, in dark mode" /></td>
  </tr>
</table>

## Linking your account

1. Make an app password for JSMusicDB. On Bluesky: Settings › Privacy and security ›
   App passwords. Do not use your own password.
2. In Preferences › Accounts, choose _Link_ next to teal.fm. Fill in your handle, such
   as `you.bsky.social`, and the app password.

The app password only goes to the server of your account, and is not kept. JSMusicDB
keeps the session it gives, on this device. To stop it, remove the app password.

## How it works

Your plays are public, as is everything in such an account. Each one is a record
(`fm.teal.feed.play`) on the server of your account, also when that is not Bluesky's. What
plays now is the record `fm.teal.actor.status`, which ends by itself within ten minutes.

The key of a play is made from its time and names. A play that is sent again, as the
answer got lost, is not there twice.

teal.fm has no hearts. Its records are not final yet, so a later version of teal.fm may
need a newer version of this plugin.
