# Making a skin

[← README](../README.md)

- [A skin's icons](#a-skins-icons)
- [A variant of a skin](#a-variant-of-a-skin)
- [A skin with styles](#a-skin-with-styles)
- [The seek bar and what moves](#the-seek-bar-and-what-moves)
- [Menus, and more of the system](#menus-and-more-of-the-system)
- [Checking a skin](#checking-a-skin)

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
Icons that only the variant has go in `plugins/{skin}/icons/{variant}/`: run
`pnpm icons` first, as in [mozilla](../plugins/mozilla/).

A skin with frosted glass has `modern: true` in `host.skins.define`: JSMusicDB
5.6 lists those apart from the classic ones. The tests compare it with the
stylesheet.

## A skin with styles

One skin can have several looks, as [linux](../plugins/linux/) has one for each
desktop. From JSMusicDB 6.0 on, name the `choice` setting that says which in
`styles`, and define the skin again with another stylesheet when it changes:
Preferences shows that setting right below the choice of a skin. Each style has
its own folder, `plugins/{skin}/styles/{style}/`, with the same in it as the
folder of a skin: `skin.css`, `icons/`, `variants/` and `ICONS.md`. `pnpm icons` and
`pnpm variants` go through all of them, and the tests check every style.

With `replaces` such a skin takes the place of older ones, for who had chosen those.

## The seek bar and what moves

With `--seek: slider` the seek bar is a slider of the system, with the
`--slider-*` values of the skin. From JSMusicDB 5.15 on that is so on the player
bar as well as on Now playing, and `--seek-buffered` is the colour of what has
loaded: give it one when the track is dark, as [windows](../plugins/windows/)
does. It shows for music that plays in the browser, and with DAC player 0.7 on
a DAC player.

From 5.15 on the art, the seek bar, the titles and the buttons move from the
player to their places on Now playing, and back. A skin needs nothing for it:
they take its `--motion` and `--slide-easing`. For a system that moves less, set
what should fade to `none`:

```css
:root {
  --playing-title: none;
  --playing-artist: none;
  /* and the player itself fades instead of sliding away */
  --playing-player-out: fade-out;
  --playing-player-in: fade-in;
}
```

The player goes first and is back before the rest: it takes half the time, or
what you set `--playing-player-motion` to.

Older versions ignore these. All of them are in the
[plugin docs](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/PLUGINS.md#skins-hostskins).

## Menus, and more of the system

From JSMusicDB 6.0 on the menu of a track has icons, also for what plugins add
to it. Set `--menu-icons: none` for a system whose menus have none, as
[adwaita](../plugins/linux/styles/adwaita/), [yaru](../plugins/linux/styles/yaru/),
[elementary](../plugins/linux/styles/elementary/), [cosmic](../plugins/linux/styles/cosmic/) and
[mozilla](../plugins/mozilla/) do. Leave it out to keep them.

On wide screens the player bar has a menu too, with what plugins add, such as
_Lyrics_. Set `--player-plugins: buttons` for a system whose apps have buttons
there instead, as [macos](../plugins/macos/), [breeze](../plugins/linux/styles/breeze/),
[windows](../plugins/windows/), [greybird](../plugins/linux/styles/greybird/),
[menta](../plugins/linux/styles/menta/) and [mint-y](../plugins/linux/styles/mint-y/) do. Leave it out for
the menu.

The times beside the seek bar are in a pill, on Now playing and in the
[Mini player](../plugins/mini-player/). Set `--play-times: plain` for a system whose
players have them as plain text, or change the pill with `--play-time-bg`,
`--play-time-color` and `--play-time-radius`.

Buttons that unlink, clear or delete are neutral with red text. When your system
has them filled, or without a colour, set `--button-destructive-bg`, `-hover-bg`,
`-active-bg`, `-border` and `-color`, as [elementary](../plugins/linux/styles/elementary/) and
[breeze](../plugins/linux/styles/breeze/) do.

Also from 6.0 on:

- `--headerbar-inactive-…`: the header bar while another window is in use,
- `--scrollbar-width`: how wide scrollbars are,
- `--tooltip-…`: the corners, shadow, room, text size and delay of a tooltip,
- `--overscroll`: whether the page stretches or bounces at its ends,
- `--haptics`: whether you can feel a switch on a phone.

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
the colours; see [scripts/skins.mjs](../scripts/skins.mjs). It puts the skin over
`test/jsmusicdb-base.css`, a copy of JSMusicDB's `src/styles/base.css`. A test
says so when the copy is behind a JSMusicDB checkout next to this repository.
