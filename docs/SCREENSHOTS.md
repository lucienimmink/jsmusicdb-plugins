# Screenshots

[← README](../README.md)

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
shot, such as with `openLink('lastfm')`, which opens the form that links an
account; [scripts/screenshots.mjs](../scripts/screenshots.mjs) describes it all,
and [lyrics](../plugins/lyrics/screenshots.mjs),
[manual-scrobbling](../plugins/manual-scrobbling/screenshots.mjs) and
[starter](../plugins/starter/screenshots.mjs) use it. The file is for this
repository only: `pnpm build` leaves it out of the zip. A test checks that
every plugin has one, and that its README shows exactly its screenshots.
