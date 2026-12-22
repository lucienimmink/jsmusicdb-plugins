# Starter

The parts of a plugin in one example, to copy from. It only adds to the app:
it changes nothing the app already does, and turned off it leaves no trace but
what it stored.

Needs JSMusicDB 4.12 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/starter-light.webp" width="480" alt="The Remembered tracks page of Starter, with the tracks of an album, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/starter-dark.webp" width="480" alt="The Remembered tracks page of Starter, with the tracks of an album, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/starter-light-xs.webp" width="200" alt="The Remembered tracks page on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/starter-dark-xs.webp" width="200" alt="The Remembered tracks page on a phone, in dark mode" /></td>
  </tr>
  <tr>
    <th>Home</th>
    <td align="center"><img src="../../docs/screenshots/starter-home-light.webp" width="480" alt="The home page with the Remembered with Starter panel, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/starter-home-dark.webp" width="480" alt="The home page with the Remembered with Starter panel, in dark mode" /></td>
  </tr>
</table>

## What it adds

| Part                  | Where in the app                                           | In the code                                                                       |
| --------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| A page                | The header's _Plugins_ view, `/plugins/starter/remembered` | [page.js](page.js): `host.pages.define`, with the order in its address            |
| A home panel          | The home page, _Remembered with Starter_                   | [panel.js](panel.js): `host.homePanels`, with a link and a setting that hides it  |
| A Now playing button  | A star on Now playing                                      | [index.js](index.js): `host.nowPlayingActions.define`                             |
| A Now playing overlay | _Track details_, over the art                              | [overlay.js](overlay.js): `host.nowPlayingOverlays.define`, `host.player`         |
| An artist button      | _Similar artists_ on the artist page                       | [similar.js](similar.js): `host.artistActions.define`                             |
| A dialog              | Opened by _Similar artists_                                | [similar.js](similar.js): `host.dialog.open`, `host.lastfm`, `host.library.match` |
| An album button       | A star on the album page                                   | [index.js](index.js): `host.albumActions.define`, `host.library.tracks`           |
| Settings              | Preferences › Plugins › Starter                            | `contributes.settings`, `host.settings`                                           |
| A settings page       | _Remembered tracks_, under the settings                    | [manage.js](manage.js): `host.settingsPages`                                      |
| Storage               | On this device                                             | [store.js](store.js): `host.storage`                                              |
| The app's elements    | Album art in the lists, a spinner while loading            | `<album-art>`, `<loading-indicator>`                                              |

_Similar artists_ sends the artist's name to Last.fm, through the app. The
button does not show in an app without a Last.fm key.

## How to use it

1. Play a track and choose the star on Now playing, or choose the star on an
   album. The plugin remembers up to 50 tracks, newest first.
2. The home page shows the last few; _Tracks on the home page_ sets how many,
   and _Show on the home page_ hides them.
3. The page lists them all, newest first or by artist, greets you with the
   _Greeting_ setting, and plays them with _Play them_.
4. _Remembered tracks_ in the plugin's settings forgets one, or all.

## Things worth copying

- `index.js` only tells the app what there is. The modules of the page and the
  settings page load when they are first opened, through `load`.
- The page's path is a pattern, `/remembered{/:order}?`, so each order has an
  address of its own. The app sets `params` from it, and the Plugins view
  links to it without the order.
- The elements' names start with the plugin's id and end with its version,
  such as `starter-page-1-4-0`. An update loads the new version without a
  reload, and the browser keeps an element once it is defined: with one name
  for every version, the page would keep the old code until the app reloads.
- A module that defines an element keeps the `current` host apart from it. A
  plugin that is turned off and on again gets a new host, but the element is
  defined only once.
- Whatever listens passes a `signal`: the one the app gives a panel, an
  overlay or a dialog, or the element's own while it is on the page.
- Storage has no events, so the store tells the parts that show the tracks
  when they change.
- The store keeps whole tracks, and track ids change when JSMusicDB moves to
  collection format 2 (JSMusicDB 5): from about 69 characters of base64 to 16
  hex characters. The app still finds a track by its old id, in
  `host.library.track` and `host.player.playTracks`, and gives it back with
  its new id. The store saves those new ids the next time it saves.
- The overlay reads `host.player.currentTime()` each time it draws, and draws
  on `progress` and on `seek`, which also comes while the music is paused.
- Everything is drawn with the app's classes from `host.styles`, so it follows
  light, dark and the accent colour without colours of its own. A home panel,
  an overlay and a dialog have the classes of buttons and boxed lists already;
  a page adopts what it uses in `static styles`.
- Everything the host hands out is a copy, so the remembered tracks can be
  stored as they are.

## What it leaves out

These need an account, more permissions, or change what the app does, and
have a plugin of their own to look at:

- the equalizer: [loudness](../loudness/);
- holding back and sending scrobbles:
  [manual-scrobbling](../manual-scrobbling/);
- statistics from a linked account: [history](../history/);
- MusicBrainz and outside HTML: [biography](../biography/).
