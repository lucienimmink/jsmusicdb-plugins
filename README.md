# JSMusicDB plugins

Plugins for [JSMusicDB](https://github.com/lucienimmink/JSMusicDB), and the
tools to build them.

A plugin is a zip with a `plugin.json` and an ES module. The owner of a
node-mp3stream server uploads it in JSMusicDB, under Preferences › Plugins,
and everyone who signs in to that server can then use it. Plugins can add
pages, a panel on the home page, buttons, overlays and visualizers on Now
playing, items in the menu of a track, playlists and what follows them, new
releases, album art, a small window on top of other apps, skins, settings, or
behaviour without any UI.

The full plugin API is described in
[PLUGINS.md](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md)
in the JSMusicDB repository. This README is the hands-on part: how to make a
plugin in this repository, try it and ship it.

## Download

[Get the zips](https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest) of the newest versions, and upload them in JSMusicDB,
under Preferences › Plugins. The link to one plugin stays the same:
`https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest/download/{id}.zip`.

What each of them does is in [the list of plugins](docs/PLUGIN-LIST.md).

## Contents

- [Download](#download)
- [Requirements](#requirements)
- [Commands](#commands)
- [Making a new plugin](#making-a-new-plugin)
- [Testing a plugin's logic](#testing-a-plugins-logic)
- [The player](#the-player)
- [Documentation](#documentation)

## Requirements

- Node.js 22 or newer
- [Rust](https://rustup.rs) 1.90 or newer, for the [player](player/) only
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
| `pnpm check`            | `validate`, the plugins' tests and a Prettier check: what CI runs            |
| `pnpm build:player`     | Makes the program of the [player](player/) for your system, in `dist/player` |
| `pnpm check:player`     | Checks the code of the [player](player/), and runs its tests                 |
| `pnpm format`           | Formats everything with Prettier                                             |
| `pnpm schema`           | Writes `schema/plugin.schema.json` for your editor, from `api-spec/`         |
| `pnpm release`          | Publishes new versions on GitHub; the release workflow runs it               |
| `pnpm screenshots [id]` | Takes the screenshots in the plugins' READMEs, in a running JSMusicDB        |

Without an `id`, `validate`, `build` and `screenshots` work on every plugin.

`build` groups the zips by type, as JSMusicDB does: `dist/skins/`,
`dist/visualizers/`, `dist/now-playing/`, `dist/playlists/`,
`dist/listening/`, `dist/collection/` and `dist/other/`. It
works out the type from what the plugin adds.

## Making a new plugin

1. Copy `plugins/starter` to `plugins/{your-id}` and delete the parts you do
   not need, from `contributes` as well as from the code. Or start from the
   two files of [your first plugin](docs/FIRST-PLUGIN.md).
2. Change `id`, `name`, `description`, `version` (start at `1.0.0`) and the
   `homepage` in `plugin.json`. Set `jsmusicdb` to the release that added the
   newest part you use.
3. Write `index.js`, using the
   [plugin API](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md).
4. Say what its README shows in `screenshots.mjs`, take them with
   `pnpm screenshots {your-id}` and add them to its README; see
   [Screenshots](docs/SCREENSHOTS.md).
5. Add a row for it to [the list of plugins](docs/PLUGIN-LIST.md).
6. `pnpm check`, then open a pull request.

Keep to the host API: plugins run in the app's page today, but will run in
a sandbox later, and code that reaches around the API will break then.
List what the plugin uses in `permissions` (such as `playback:read` or
`network:example.com`) so the people turning it on know.

## Testing a plugin's logic

[test/fake-host.mjs](test/fake-host.mjs) stands in for the JSMusicDB host,
so a plugin's logic can be tested in Node with `node:test`, without the
app. See [test/biography.test.mjs](test/biography.test.mjs). Tests live in
`test/`, not in the plugin's folder, so they stay out of its zip.

To test elements as well, [test/dom.mjs](test/dom.mjs) gives the fake host
the real Lit and a DOM; see
[test/history-page.test.mjs](test/history-page.test.mjs). Try the
plugin in the app as well, with `pnpm dev`.

## The player

[player/](player/) is a program of its own, not a plugin to upload: it plays
JSMusicDB straight to a DAC, gapless and at the file's own sample rate, on the
computer the DAC is connected to. In the app it shows up under _Play on_.

## Documentation

| Document                                                                               | What it covers                                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| [The plugins](docs/PLUGIN-LIST.md)                                                     | Every skin, visualizer and other plugin, and what it is an example of |
| <a name="your-first-plugin-step-by-step"></a>[Your first plugin](docs/FIRST-PLUGIN.md) | The smallest plugin, from an empty folder to a zip, step by step      |
| <a name="checking-a-skin"></a>[Making a skin](docs/SKINS.md)                           | Icons, variants, and checking that a skin is readable                 |
| [Screenshots](docs/SCREENSHOTS.md)                                                     | Taking the screenshots in the plugins' READMEs                        |
| [Releasing, and the API spec](docs/RELEASING.md)                                       | CI, publishing a version, and moving the API spec forward             |
| [The player](player/README.md)                                                         | Playing straight to a DAC: installing it, sharing or renaming a DAC   |
| [API spec changes](docs/PLUGINS-API-SPEC.md), [server side](docs/PLUGINS-SERVER.md)    | The design of plugins                                                 |
| [Writing plugins](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md) | The full plugin API, in the JSMusicDB repository                      |
