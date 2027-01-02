# New releases

New releases by artists in your collection, from [ListenBrainz](https://listenbrainz.org/explore/fresh-releases/), on the home page and the artist pages. No account and no feed needed.

Needs JSMusicDB 5.16 or newer.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-releases-light.webp" width="480" alt="New releases by artists in the collection on the home page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-releases-dark.webp" width="480" alt="New releases by artists in the collection on the home page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-releases-light-xs.webp" width="200" alt="New releases by artists in the collection on the home page, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/listenbrainz-releases-dark-xs.webp" width="200" alt="New releases by artists in the collection on the home page, on a phone, in dark mode" /></td>
  </tr>
</table>

## Settings

In Preferences › Plugins › New releases. The list follows a change at once.

| Setting           | Default |                                                                 |
| ----------------- | ------- | --------------------------------------------------------------- |
| Days back         | 14      | How long a release counts as new                                |
| Upcoming releases | On      | Also those of the coming days                                   |
| Singles           | Off     | Also singles, not only albums and EPs                           |
| Compilations      | Off     | Also albums by various artists, and collections of older tracks |

## How it works

The plugin reads what ListenBrainz lists, at most once an hour, and shows what is
by artists in your collection (`host.library.match`), without what you have already, also as another edition, such as
_(Live)_ or _(Deluxe Edition)_: in a panel on the home
page (`host.homePanels`) and under the albums of an artist (`host.artistPanels`).
A tag says what each one is: _Album_, _EP_, _Single_, _Compilation_, _Live album_,
_Soundtrack_ and so on, as MusicBrainz has it. At the end of the row is the day it came or comes out: of the
first edition, when there are more. A release links to its page on
MusicBrainz, where ListenBrainz has it from. ListenBrainz only
learns that somebody asks for new releases, not what is in your collection.
