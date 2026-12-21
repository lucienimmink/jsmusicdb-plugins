# Biography

A button on the artist page and the album page that opens their story in a
dialog: who the artist is, where they come from, when the album came out
and what it is about. The button only shows when there is a story to tell.

Needs JSMusicDB 4.7 with plugin support, including artist and album page
actions, `host.dialog`, `host.lastfm` and `host.musicbrainz`.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/biography-light.webp" width="480" alt="The biography of Ayreon in a dialog over the artist page, with facts from MusicBrainz above the text, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/biography-dark.webp" width="480" alt="The biography of Ayreon in a dialog over the artist page, with facts from MusicBrainz above the text, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/biography-light-xs.webp" width="200" alt="The biography of Ayreon on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/biography-dark-xs.webp" width="200" alt="The biography of Ayreon on a phone, in dark mode" /></td>
  </tr>
</table>

## Where the text comes from

1. **Last.fm**, through the app (`host.lastfm`): the artist's biography or
   the album's wiki. A JSMusicDB built without a Last.fm API key has no
   Last.fm, and the plugin goes straight to Wikipedia.
2. **Wikipedia**: MusicBrainz gives the artist's or album's Wikidata item,
   Wikidata the article in the chosen language (or English), and Wikipedia
   its first paragraphs.

The _Where to look first_ setting changes the order, or keeps to one
source. Both texts are CC BY-SA; the dialog names the source, with a link
to the whole article.

Next to the text: facts from MusicBrainz, such as the type, the country,
the years and the members of a band, or an album's type and release date.

## Matching

- Artists by their MusicBrainz id when the library has one, then by the id
  Last.fm gives, and otherwise by name, but only on a sure match (score
  100), so it never shows the story of someone else with the same name.
- Albums by the release id in their tags, otherwise by album and artist
  name. Edition suffixes such as "(Deluxe Edition)" are tried without when
  the full name finds nothing.

## Settings

| Setting                             | Default            |
| ----------------------------------- | ------------------ |
| Biography button on the artist page | On                 |
| Biography button on the album page  | On                 |
| Language                            | The app's language |
| Where to look first                 | Last.fm first      |

## Cache

What it finds is kept on the device for 30 days, "nothing found" for a
week. A source that cannot be reached is not taken as "nothing found": it
is asked again next time. The dialog shows the kept text at once, and looks
for a newer one when it is more than a day old. Offline, the button opens
what was kept.

The design is in JSMusicDB's
[docs/plugins/biography.md](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/plugins/biography.md).
