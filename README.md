# JSMusicDB plugins

Plugins for [JSMusicDB](https://github.com/lucienimmink/JSMusicDB), and the
tools to build them.

A plugin is a zip with a `plugin.json` and an ES module. The owner of a
node-mp3stream server uploads it in JSMusicDB, under Preferences › Plugins,
and everyone who signs in to that server can then use it. Plugins can add
pages, a panel on the home page, buttons, overlays and visualizers on Now
playing, settings, or behaviour without any UI.

The full plugin API is described in
[PLUGINS.md](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md)
in the JSMusicDB repository. This README is the hands-on part: how to make a
plugin in this repository, try it and ship it.

## Download

[Get the zips](https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest) of the newest versions, and upload them in JSMusicDB,
under Preferences › Plugins. The link to one plugin stays the same:
`https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest/download/{id}.zip`.

## The plugins

| Plugin                                          | What it shows you                                                                                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [adwaita](plugins/adwaita/)                     | A skin after GNOME's libadwaita, with solid surfaces, round corners and a blue accent                                                                                          |
| [aqua](plugins/aqua/)                           | A skin after macOS: only CSS, with light and dark in one stylesheet                                                                                                            |
| [aurora](plugins/aurora/)                       | A visualizer on Now playing: a small canvas that CSS makes large, with colours made from the accent colour                                                                     |
| [beat-ripples](plugins/beat-ripples/)           | A visualizer on Now playing that finds the beat in the bass, and comes to rest by itself                                                                                       |
| [biography](plugins/biography/)                 | Artist and album page buttons, a dialog, Last.fm and MusicBrainz through the host, outside APIs, a cache in storage, tests                                                     |
| [breeze](plugins/breeze/)                       | A skin after KDE Plasma, with cool greys and thin frames                                                                                                                       |
| [cosmic](plugins/cosmic/)                       | A skin after COSMIC on Pop!_OS, with calm greys, round shapes and a teal accent                                                                                                |
| [elementary](plugins/elementary/)               | A skin after Pantheon on elementary OS, with bright surfaces, soft shadows and a blueberry accent                                                                              |
| [fluent](plugins/fluent/)                       | A skin after Windows 11, with a background that takes a little of the accent colour                                                                                            |
| [greybird](plugins/greybird/)                   | A skin after Xfce, as in Xubuntu, with middle greys, clear lines and a blue accent                                                                                             |
| [history](plugins/history/)                     | A page with a period in its address, a home panel with a link, Last.fm and ListenBrainz statistics, finding music in the collection, a cache in storage, tests of its elements |
| [loudness](plugins/loudness/)                   | The equalizer: a preset of its own, switched on and off from a Now playing button, and storage                                                                                 |
| [lyrics](plugins/lyrics/)                       | An overlay on Now playing that follows the music, a lookup on an outside service, a cache with a limit, tests of its element                                                   |
| [manual-scrobbling](plugins/manual-scrobbling/) | Holding the app's scrobbles back, Last.fm and ListenBrainz through the host, a page in the Plugins view, settings that hide, tests                                             |
| [material-you](plugins/material-you/)           | A skin after Google's Material You: every surface is made from the colour of the album art, in CSS                                                                             |
| [menta](plugins/menta/)                         | A skin after MATE, with plain greys, small corners and a soft green accent                                                                                                     |
| [mint-y](plugins/mint-y/)                       | A skin after Cinnamon on Linux Mint, with cool greys and an aqua accent                                                                                                        |
| [missing-albums](plugins/missing-albums/)       | An artist page button that opens a dialog, MusicBrainz through the host, comparing a discography with the collection, a cache in storage, settings, tests                      |
| [note-wheel](plugins/note-wheel/)               | A visualizer on Now playing, in SVG and CSS, that finds the notes in the frequencies of the music                                                                              |
| [oscilloscope](plugins/oscilloscope/)           | A visualizer on Now playing, drawn on a canvas from the samples of the music                                                                                                   |
| [paste-playlist](plugins/paste-playlist/)       | An entry on the playlists page with a form of its own, a playlist of tracks found by name, reading text and playlist files, storage, tests of its form                         |
| [ridgelines](plugins/ridgelines/)               | A visualizer on Now playing that keeps the last seconds of both channels, and stands still while paused                                                                        |
| [similar-artists](plugins/similar-artists/)     | An artist page button that opens a dialog, Last.fm through the host, finding artists in the collection, tests                                                                  |
| [spectrum-analyser](plugins/spectrum-analyser/) | Three visualizers on Now playing, drawn on a canvas from the frequencies of the music, with their look in CSS                                                                  |
| [starter](plugins/starter/)                     | The one to copy from: a page, a home panel, a button and an overlay on Now playing, an album button, settings and a settings page, storage and playback                        |
| [system](plugins/system/)                       | A skin that follows the system: it uses one of the other skins                                                                                                                 |
| [tape-reels](plugins/tape-reels/)               | A visualizer on Now playing that follows the time of the track instead of its sound, in SVG                                                                                    |
| [volume](plugins/volume/)                       | An overlay on Now playing as small as its slider, which hides its button where it is of no use; what it sets is kept on the device                                             |
| [vu-meters](plugins/vu-meters/)                 | Two visualizers on Now playing, in SVG and CSS from the samples of each channel, that make room for the art                                                                    |
| [webhook-scrobbler](plugins/webhook-scrobbler/) | No UI: playback events, a text setting, and a request to a URL of your own                                                                                                     |
| [yaru](plugins/yaru/)                           | A skin after Ubuntu, with Ubuntu's font, soft greys and an orange accent                                                                                                       |

## The player

[player/](player/) is a program of its own, not a plugin to upload: it plays
JSMusicDB straight to a DAC, gapless and at the file's own sample rate, on the
computer the DAC is connected to. In the app it shows up under _Play on_.

## Requirements

- Node.js 22 or newer
- pnpm (`corepack enable` installs the version in `package.json`)
- A JSMusicDB checkout, to try plugins on its dev server

The API spec is a git submodule in `api-spec/`, so clone with it:

```sh
git clone --recurse-submodules https://github.com/lucienimmink/jsmusicdb-plugins.git
pnpm install
```

In a clone made without it, run `git submodule update --init` first.

## Commands

| Command                 | What it does                                                                 |
| ----------------------- | ---------------------------------------------------------------------------- |
| `pnpm validate [id]`    | Checks plugins the way the server does on upload, and a little more          |
| `pnpm build [id]`       | Writes `dist/{type}/{id}-{version}.zip`, ready to upload                     |
| `pnpm dev <id>`         | Serves one plugin on `http://localhost:5174/` for JSMusicDB to load          |
| `pnpm test`             | Runs the plugins' tests in [test/](test/)                                    |
| `pnpm check`            | `validate`, the tests, the player and a Prettier check: what CI runs         |
| `pnpm build:player`     | Makes the program of the [player](player/) for your system, in `dist/player` |
| `pnpm check:player`     | Checks the types of the [player](player/), and runs its tests                |
| `pnpm format`           | Formats everything with Prettier                                             |
| `pnpm schema`           | Writes `schema/plugin.schema.json` for your editor, from `api-spec/`         |
| `pnpm release`          | Publishes new versions on GitHub; the release workflow runs it               |
| `pnpm screenshots [id]` | Takes the screenshots in the plugins' READMEs, in a running JSMusicDB        |

Without an `id`, `validate`, `build` and `screenshots` work on every plugin.

`build` groups the zips by type: `dist/skins/`, `dist/visualizers/` and
`dist/other/`. It works out the type from what the plugin adds.

## Your first plugin, step by step

This makes the smallest plugin there is, `my-plugin`. It has no UI and does
nothing: it shows up in Preferences › Plugins with one switch, which is all it
takes to see how a plugin gets from this folder into the app. For a plugin
with something in every place, see [starter](plugins/starter/).

### 1. A folder under `plugins/`

```text
plugins/my-plugin/
├── plugin.json   what the plugin is and what it adds
└── index.js      the code JSMusicDB runs
```

The folder's name must be the plugin's `id`. Only `.js`, `.css`, `.json`,
`.svg`, `.png`, `.webp`, `.woff2`, `.txt` and `.md` files are allowed; the
server rejects a zip with anything else.

### 2. `plugin.json`

```json
{
  "id": "my-plugin",
  "name": "My plugin",
  "version": "1.0.0",
  "description": "The smallest plugin: it shows up in Preferences › Plugins with one switch, and does nothing else.",
  "author": "Jane Doe",
  "jsmusicdb": "^4.7 || ^5.0",
  "entry": "index.js",
  "contributes": {
    "settings": [
      {
        "type": "boolean",
        "key": "example",
        "title": "Example switch",
        "subtitle": "Shows how a setting looks. It does nothing yet.",
        "default": false
      }
    ]
  }
}
```

- `id`: lowercase letters, digits and dashes. It also prefixes the plugin's
  routes, element names and storage, so plugins never clash.
- `version`: a semantic version. Uploading a higher version updates the
  plugin.
- `jsmusicdb`: the plugin API versions the plugin works with. JSMusicDB skips
  a plugin whose range does not include its own API version and says why. A
  caret range stops at the next major: `^4.7` does not include 5.0, so name
  each major the plugin works with, such as `^4.7 || ^5.0`.
- `entry`: the module JSMusicDB imports.
- `icon` is optional: an `.svg` in the folder, shown next to the plugin's
  name.
- `contributes`: what the plugin adds. JSMusicDB reads this **before** it
  runs any code, which is why the switch appears without a line of code
  behind it. A `boolean` setting is a switch; `number`, `choice` and `text`
  settings exist too.

In VS Code, `plugin.json` is checked and completed as you type, from
`schema/plugin.schema.json`, which `pnpm install` builds from the API
spec. Do not add a
`$schema` property to a manifest: the server rejects unknown properties.

### 3. `index.js`

```js
export function activate(host) {
  console.info(`${host.plugin.name} ${host.plugin.version} is active`);
}
```

JSMusicDB calls `activate(host)` once the app is ready. It must exist, even
when it does nothing. `host` is the whole plugin API: player, library,
pages, settings, storage and more. To give the switch a meaning, read it and
follow its changes:

```js
export function activate(host) {
  const apply = on => console.info(`Example switch is ${on ? 'on' : 'off'}`);
  apply(host.settings.get('example'));
  host.settings.on('change', ({ key, value }) => {
    if (key === 'example') apply(value);
  });
}
```

Listeners added through `host` stop by themselves when the plugin is turned
off, so there is nothing to clean up.

### 4. Check it

```sh
pnpm validate my-plugin
```

This checks `plugin.json` against the same schema the server uses, that the
files it names exist, that there are no forbidden file types and that the
entry module exports `activate`. It lists every problem at once.

### 5. Try it in JSMusicDB

No server or zip needed. In this repository:

```sh
pnpm dev my-plugin
```

In a JSMusicDB checkout, start its dev server with `pnpm start`, sign in,
and in the browser console:

```js
await loadPlugin('http://localhost:5174/');
```

The console says _My plugin 1.0.0 is active_, and Preferences › Plugins
lists _My plugin_, marked _from a dev server_, with its switch. After a
change, call `loadPlugin` again; reload the app if you changed a custom
element.

### 6. Ship it

```sh
pnpm build my-plugin
```

writes `dist/other/my-plugin-1.0.0.zip`. A plugin manager on the server uploads
it in Preferences › Plugins. A new plugin starts turned off, so turn it on
there for everyone.

Browsers keep a plugin's files for a year, by version. A changed plugin
uploaded under the same version reaches the server, but not the browsers
that already have it: they keep running the old code. Bump `version` for
every zip you upload, and use `pnpm dev` while you work on it.

## Making a new plugin

1. Copy `plugins/starter` to `plugins/{your-id}` and delete the parts you do
   not need, from `contributes` as well as from the code. Or start from the
   two files above.
2. Change `id`, `name`, `description`, `version` (start at `1.0.0`) and the
   `homepage` in `plugin.json`. Set `jsmusicdb` to the release that added the
   newest part you use.
3. Write `index.js`, using the
   [plugin API](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md).
4. Say what its README shows in `screenshots.mjs`, take them with
   `pnpm screenshots {your-id}` and add them to its README; see
   [Screenshots](#screenshots).
5. Add a row for it to the table at the top of this README.
6. `pnpm check`, then open a pull request.

Keep to the host API: plugins run in the app's page today, but will run in
a sandbox later, and code that reaches around the API will break then.
List what the plugin uses in `permissions` (such as `playback:read` or
`network:example.com`) so the people turning it on know.

## Screenshots

Every plugin's README shows it in the app, in light and dark. What it shows
is in the plugin's `screenshots.mjs`, and `pnpm screenshots` takes them:

```sh
pnpm screenshots                 # every plugin
pnpm screenshots aurora lyrics   # some of them
pnpm screenshots --size narrow   # only the phone layout (or wide)
```

They are taken in JSMusicDB's dev server, in the same way as JSMusicDB's own
screenshots and with the same made-up Last.fm and ListenBrainz data. That
needs a JSMusicDB checkout next to this repository (or `--jsmusicdb <path>`)
where you ran `pnpm install` and, once, `pnpm screenshots --login`, and its
dev server running with `pnpm start`. The plugins are loaded from this
checkout, so the screenshots show your code, not what the server has.
The run uses a copy of that profile, so nothing it changes is kept.

The images go to `docs/screenshots/`: `{name}-light.webp` and
`{name}-dark.webp` at 1920×1040, and with `-xs` at 824×1830, the phone
layout. A shot with an `animation`, which every visualizer has, also gives
`{name}-light-animated.webp` and `{name}-dark-animated.webp` at half that
size, to show how it moves; those need [ffmpeg](https://ffmpeg.org), and
`--no-animations` leaves them out. A visualizer's animation is the same in
every run; a page's, such as the lyrics, is recorded in real time.
A plugin's `screenshots.mjs` says which to take, where and how:

```js
export default {
  shots: [
    // one of its visualizers on Now playing, with the music playing
    { name: 'aurora', visualizer: 'aurora' },
    // a page, wide and narrow
    { name: 'history', route: '/plugins/history/month' },
    // a page, and eight seconds of it as the track plays on
    { name: 'lyrics', route: '/playing', animation: { duration: 8000 } },
  ],
};
```

It can also put things in the plugin's storage first, answer the plugin's
`fetch()` calls instead of the network, and click through the app before a
shot; [scripts/screenshots.mjs](scripts/screenshots.mjs) describes it all,
and [lyrics](plugins/lyrics/screenshots.mjs),
[manual-scrobbling](plugins/manual-scrobbling/screenshots.mjs) and
[starter](plugins/starter/screenshots.mjs) use it. The file is for this
repository only: `pnpm build` leaves it out of the zip. A test checks that
every plugin has one, and that its README shows exactly its screenshots.

## Testing a plugin's logic

[test/fake-host.mjs](test/fake-host.mjs) stands in for the JSMusicDB host,
so a plugin's logic can be tested in Node with `node:test`, without the
app. See [test/biography.test.mjs](test/biography.test.mjs). Tests live in
`test/`, not in the plugin's folder, so they stay out of its zip.

To test elements as well, [test/dom.mjs](test/dom.mjs) gives the fake host
the real Lit and a DOM; see
[test/history-page.test.mjs](test/history-page.test.mjs). Try the
plugin in the app as well, with `pnpm dev`.

## A skin's icons

The icons of a skin are SVGs in `plugins/{skin}/icons/`, with the names of
JSMusicDB's icons. `pnpm icons {skin}` puts them in its `skin.css`; the folder
itself stays out of the zip. They come from the system's own icon set and keep
its licence, which `ICONS.md` in the skin's folder names: not everything here is
MIT.

## A variant of a skin

A skin can have a variant, such as _Breeze Glass_: `plugins/{skin}/variants/`
has only what differs, and `pnpm variants {skin}` makes a whole stylesheet of it
with `skin.css`. Run it after changing either. The folder stays out of the zip.

A skin with frosted glass has `modern: true` in `host.skins.define`: JSMusicDB
5.16 lists those apart from the classic ones. The tests compare it with the
stylesheet.

## Checking a skin

A skin must stay readable, whoever makes it. `pnpm check`, and so CI and a
release, checks every plugin that adds one: it may only set custom properties
in one `:root` rule, without addresses of other servers, and must meet WCAG 2.2
AA in light and dark. Text, dimmed text and the accent need a contrast of 4.5,
and so does the text of the header bar, the chosen tab, toasts and tooltips. The
focus ring and a switch of its own need 3. That is also with the accents that
album art gives.

```sh
pnpm check-skin path/to/skin.css
```

It needs Chrome or Chromium (`CHROME_PATH` says which), as a browser works out
the colours; see [scripts/skins.mjs](scripts/skins.mjs). It puts the skin over
`test/jsmusicdb-base.css`, a copy of JSMusicDB's `src/styles/base.css`. A test
says so when the copy is behind a JSMusicDB checkout next to this repository.

## Releasing

Every pull request runs [CI](.github/workflows/ci.yml): it
validates, checks formatting, builds every plugin and keeps the zips as a
workflow artifact.
On main, the release workflow below does the checks. A change to the
[player](player/) is also tested on Linux and Windows.

To publish a version, bump `version` in its `plugin.json` and push to `main`.
The [release workflow](.github/workflows/release.yml) finds the versions that
have no release yet ([scripts/release.mjs](scripts/release.mjs)). For each it:

- makes a release named `{id}@{version}`, with the zip,
- replaces `{id}.zip` in the [downloads](https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest), which always have the newest
  version of every plugin.

A change without a new version is not published. `pnpm release --dry-run` says
what is new; it needs the [GitHub CLI](https://cli.github.com).

## The API spec

The [node-mp3stream API spec](https://github.com/lucienimmink/node-mp3stream-openapi-spec)
is the single source of truth for node-mp3stream's API, plugins included
(from 6.1.0 on). It is a submodule in `api-spec/`, as in JSMusicDB and
node-mp3stream, and the server checks uploads against the same
`PluginManifest` schema in it. So `pnpm validate` reads the manifest schema
straight from `api-spec/openapi.yaml`; nothing in this repository keeps a
copy. It stops with an error when the submodule is missing or older than
6.1.0.

`schema/plugin.schema.json` is only for editors. It is not committed;
`pnpm install` writes it, and `pnpm schema` writes it again.

When the spec changes, move the submodule forward and commit that:

```sh
git submodule update --remote api-spec
pnpm schema
pnpm check
git commit -am "API spec x.y.z"
```

## Background

[docs/](docs/) holds the design: the
[plugin plan](docs/PLUGINS-PLAN.md), the
[API spec changes](docs/PLUGINS-API-SPEC.md) and the
[server side](docs/PLUGINS-SERVER.md).
