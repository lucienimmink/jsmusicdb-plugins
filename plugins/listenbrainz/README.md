# ListenBrainz

Sends what you play to [ListenBrainz](https://listenbrainz.org), tells it what plays now, keeps your hearts there and shows your last listens on the home page.

Needs JSMusicDB 6.0 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-light.webp" width="480" alt="The form that links a ListenBrainz account, in Preferences › Accounts, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-dark.webp" width="480" alt="The form that links a ListenBrainz account, in Preferences › Accounts, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-light-xs.webp" width="200" alt="The form that links a ListenBrainz account, in Preferences › Accounts, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-dark-xs.webp" width="200" alt="The form that links a ListenBrainz account, in Preferences › Accounts, on a phone, in dark mode" /></td>
  </tr>
</table>

## Linking your account

In Preferences › Accounts, choose _Link_ next to ListenBrainz. The form has a link to
your settings on ListenBrainz: copy your user token there, and paste it in the form.
JSMusicDB keeps it on this device.

Was your account linked before JSMusicDB 6.0? It still is: install the plugin and
turn it on. What you played in between was kept, and is sent then.

## How it works

JSMusicDB itself decides when a play counts: a track longer than 30 seconds, after
half its length or four minutes. What ListenBrainz does not take is kept and sent
later, as an `import`, up to 1000 listens at a time.

A listen has the MusicBrainz ids from the tags of your files, when they have them.
ListenBrainz keeps hearts with a MusicBrainz recording. Without its id, the plugin
looks it up by name; a track MusicBrainz does not know cannot be loved there.

## For other plugins

What ListenBrainz tells anyone, other plugins read through this one (since 1.1.0), such
as _Listening history_:

```js
const answer = await host.scrobbling.read(
  'listenbrainz',
  `/stats/user/${encodeURIComponent(name)}/artists`,
  { range: 'month' },
);
```

It reads a user's statistics (`/stats/user/{name}/…`), listens (`/user/{name}/listens`)
and the playlists made for them (`/user/{name}/playlists/createdfor`), and a public
playlist (`/playlist/{mbid}`), and nothing else. It never sends your token.
`undefined` means ListenBrainz has not worked them out yet.
