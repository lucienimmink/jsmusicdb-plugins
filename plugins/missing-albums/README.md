# Missing albums

A button on the artist page that opens a dialog with the artist's albums that
are not in your collection, according to MusicBrainz, newest first. Each one
links to its page on MusicBrainz.

Needs JSMusicDB 4.11 or newer. It works best when your collection has
MusicBrainz IDs: look up missing ones in Preferences › Collection.

<table>
  <tr>
    <th></th>
    <th>Light</th>
    <th>Dark</th>
  </tr>
  <tr>
    <th>Desktop</th>
    <td align="center"><img src="../../docs/screenshots/missing-albums-light.webp" width="480" alt="Albums by Ayreon that are not in the collection, in a dialog over the artist page, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/missing-albums-dark.webp" width="480" alt="Albums by Ayreon that are not in the collection, in a dialog over the artist page, in dark mode" /></td>
  </tr>
  <tr>
    <th>Mobile</th>
    <td align="center"><img src="../../docs/screenshots/missing-albums-light-xs.webp" width="200" alt="Albums by Ayreon that are not in the collection, on a phone, in light mode" /></td>
    <td align="center"><img src="../../docs/screenshots/missing-albums-dark-xs.webp" width="200" alt="Albums by Ayreon that are not in the collection, on a phone, in dark mode" /></td>
  </tr>
</table>

## Settings

Albums always show. EPs, singles, live albums, compilations and everything
else, such as remixes and demos, each have a switch, off by default. What is
two of these, such as a live EP, shows when both are on.

## How it works

- The artist is the one with the MusicBrainz ID in your collection. Without
  one, the plugin searches by name, and only goes on when MusicBrainz knows
  exactly one artist with that name.
- MusicBrainz gives the artist's release groups: an album, whatever its
  edition. What only has bootlegs is left out, as on its website. At most 1000
  are read.
- Your albums are found by title, without case, accents, punctuation and
  suffixes such as _(Deluxe Edition)_. An album made with others also counts
  when your collection has it under one of them.
- Your album has the ID of a release: one edition. When its title is not on
  the list, or is there more than once, as for an album and its title track's
  single, the plugin asks MusicBrainz which release group it is. That takes a
  second for each album, so the list shows first and changes as answers come.
- A discography is kept on the device for a week, and the release group of a
  release for good. Closing the dialog stops the looking up.
