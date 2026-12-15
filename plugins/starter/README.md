# Starter

Every part of a plugin in one small example, to copy from. It only adds to
the app: it changes nothing the app already does, and turned off it leaves
no trace but what it stored.

Needs JSMusicDB 4.7 with plugin support.

## What it adds

| Part                 | Where in the app                                           | In the code                                                                |
| -------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------- |
| A page               | The header's _Plugins_ view, `/plugins/starter/remembered` | `host.pages.define`, a Lit element built with `host.lit` and `host.styles` |
| A home panel         | The home page, _Remembered with Starter_                   | `host.homePanels.define`                                                   |
| A Now playing button | A star on Now playing                                      | `host.nowPlayingActions.define`                                            |
| Settings             | Preferences › Plugins › Starter                            | `contributes.settings`, `host.settings`                                    |
| Storage              | On this device                                             | `host.storage`                                                             |
| Playback             | _Play them_ on the page                                    | `host.player.playTracks`                                                   |
| Album art            | Next to each remembered track                              | The app's `<album-art>` element                                            |
| A notification       | When a track is remembered                                 | `host.notify`                                                              |

## How to use it

1. Play a track and choose the star on Now playing. The plugin remembers it,
   up to 50 tracks, newest first.
2. The home page shows the last few; _Tracks on the home page_ sets how
   many.
3. The page lists them all, greets you with the _Greeting_ setting, and
   plays them with _Play them_.

## Things worth copying

- The page's element name starts with the plugin's id and ends with its
  version, such as `starter-page-1-2-0`. An update loads the new version
  without a reload, and the browser keeps an element once it is defined:
  with one name for every version, the page would keep the old code until
  the app reloads.
- The home panel draws again when a setting changes, and stops listening
  through the `signal` the host gives it.
- The page and the home panel share one row, drawn with the app's classes
  (`boxed-list`, `row`, `row-title`, `row-subtitle`, `small`, `muted`), so
  they follow light, dark and the accent colour without any CSS of their
  own.
- The page is laid out as the app's own pages: a
  `container container-block` with an `h2.header` and a `.section` under
  it, from `host.styles` adopted in `static styles`. A home panel needs
  none of that: the app makes it a `.section` with those styles already.
- The album art is the app's own `<album-art>` element, given the album's
  artist, name and MusicBrainz id from the track. It finds the art as the
  app does, so art the app already found shows at once, and it loads only
  when the row scrolls into view. `host.styles.layout` sizes it in a row.
- Everything the host hands out is a copy, so the remembered tracks can be
  stored as they are.
