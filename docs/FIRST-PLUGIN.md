# Your first plugin, step by step

[← README](../README.md)

- [1. A folder under `plugins/`](#1-a-folder-under-plugins)
- [2. `plugin.json`](#2-pluginjson)
- [3. `index.js`](#3-indexjs)
- [4. Check it](#4-check-it)
- [5. Try it in JSMusicDB](#5-try-it-in-jsmusicdb)
- [6. Ship it](#6-ship-it)

This makes the smallest plugin there is, `my-plugin`. It has no UI and does
nothing: it shows up in Preferences › Plugins with one switch, which is all it
takes to see how a plugin gets from this folder into the app. For a plugin
with something in every place, see [starter](../plugins/starter/).

## 1. A folder under `plugins/`

```text
plugins/my-plugin/
├── plugin.json   what the plugin is and what it adds
└── index.js      the code JSMusicDB runs
```

The folder's name must be the plugin's `id`. Only `.js`, `.css`, `.json`,
`.svg`, `.png`, `.webp`, `.woff2`, `.txt` and `.md` files are allowed; the
server rejects a zip with anything else.

## 2. `plugin.json`

```json
{
  "id": "my-plugin",
  "name": "My plugin",
  "version": "1.0.0",
  "description": "The smallest plugin: it shows up in Preferences › Plugins with one switch, and does nothing else.",
  "author": "Jane Doe",
  "jsmusicdb": "^4.7 || ^5.0 || ^6.0",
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
  each major the plugin works with, such as `^4.7 || ^5.0 || ^6.0`.
- `requires`, optional: other plugins it needs, such as `{ "lastfm": "^1.0" }`. They
  start first, and without them it waits. From JSMusicDB 6.0 on.
- `entry`: the module JSMusicDB imports.
- `icon` is optional: an `.svg` in the folder, shown next to the plugin's
  name, and for a service to scrobble to also in Preferences › Accounts. It is
  drawn in the text colour: use one colour.
- `contributes`: what the plugin adds. JSMusicDB reads this **before** it
  runs any code, which is why the switch appears without a line of code
  behind it. A `boolean` setting is a switch; `number`, `choice` and `text`
  settings exist too.

In VS Code, `plugin.json` is checked and completed as you type, from
`schema/plugin.schema.json`, which `pnpm install` builds from the API
spec. Do not add a
`$schema` property to a manifest: the server rejects unknown properties.

## 3. `index.js`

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

## 4. Check it

```sh
pnpm validate my-plugin
```

This checks `plugin.json` against the same schema the server uses, that the
files it names exist, that there are no forbidden file types and that the
entry module exports `activate`. It lists every problem at once.

## 5. Try it in JSMusicDB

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

## 6. Ship it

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
