# The player

A program that plays [JSMusicDB](https://github.com/lucienimmink/JSMusicDB) on a DAC. It runs on the computer the DAC is connected to, with or without a screen; the app on your phone or in your browser is the remote control.

It is not a plugin you upload: a plugin runs in the browser, which cannot play straight to a DAC. You start this one on the computer itself.

- **Gapless**: the next track is ready before the current one ends, also for an album in one file with a cue sheet.
- **At the file's own sample rate**: the device switches with the music. No mixer, no resampling, no volume control, no equalizer and no ReplayGain in between, unless you [share the device](#share-the-device).
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.
- **Keeps itself up to date**: a new version starts once nothing plays.
- **A small window** for its settings, and an icon in the tray. Or none of that: it runs just as well [without a screen](#without-the-window).

Between two tracks with another sample rate the device switches, which takes a moment of silence. [Share the device](#share-the-device) if you would rather have no silence there either.

> An early version, tested on Linux and Windows with a DAC. **macOS is experimental**: nobody has listened to it there with a DAC yet.

You need a [node-mp3stream](https://github.com/lucienimmink/node-mp3stream) server, 8.2 or later, and an account on it.

## Contents

- [Install it](#install-it)
- [The window](#the-window)
- [Without the window](#without-the-window)
- [Start it with the computer](#start-it-with-the-computer)
- [Updates](#updates)
- [More than one DAC](#more-than-one-dac)
- [Rename a device](#rename-a-device)
- [Share the device](#share-the-device)
- [Good to know](#good-to-know)
- [Uninstall](#uninstall)
- [Privacy](#privacy)
- [Development](#development)

## Install it

In [its window](#the-window), sign in to your server, and choose the audio device and a name for it. After that, choose it in JSMusicDB under **Play on**, signed in with the same account.

**Turn your amplifier down before the first track**: the volume is always 100%.

### Windows

1. Download [jsmusicdb-player-windows-x64.zip](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-windows-x64.zip) and unpack it to a folder where it can stay.
2. Start `jsmusicdb-player.exe`. Windows does not know its maker, and warns: choose **More info** and then **Run anyway**. Its window opens. From then on, **JSMusicDB player** is in the start menu. If you move the folder, open the program there once.

### Linux

Download the package for your system and install it. It brings mpv along, and puts **JSMusicDB player** in the menu of your desktop.

| System                                           | Most computers                                                                                                    | Raspberry Pi and other 64-bit ARM                                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Debian 13, Ubuntu 24.04, Linux Mint 22, or later | [.deb](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-x64.deb) | [.deb](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-arm64.deb) |
| Fedora, openSUSE Tumbleweed                      | [.rpm](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-x64.rpm) | [.rpm](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-arm64.rpm) |

In a terminal, in the folder with the download: `sudo apt install ./jsmusicdb-player-linux-x64.deb` or `sudo dnf install ./jsmusicdb-player-linux-x64.rpm`. On openSUSE it is `sudo zypper install --allow-unsigned-rpm` with that file.

A package does not [update itself](#updates): the window says when there is a new one. The program does, when you unpack it yourself, in a folder of your own. That also works on other systems:

```sh
sudo apt install mpv   # or what your system uses; 0.37 or later
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-x64.tar.gz | tar xz
cd jsmusicdb-player-linux-x64
./jsmusicdb-player window
```

On a Raspberry Pi with a 64-bit system it is `linux-arm64` in place of `linux-x64`.

### macOS

For a Mac with Apple silicon. With [Homebrew](https://brew.sh/), in Terminal:

```sh
brew install mpv
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-macos-arm64.tar.gz | tar xz
cd jsmusicdb-player-macos-arm64
./jsmusicdb-player window
```

There is none for a Mac with an Intel processor, for which Homebrew no longer makes mpv. Download it this way and not with your browser: the program is not signed with an Apple account, and macOS refuses such a program from a browser.

A new version for macOS can come some time after the one for the other systems.

## The window

<table>
  <tr>
    <td align="center"><img src="../docs/screenshots/player-light.webp" width="368" alt="The window of the player: a DAC with the name Living room, and switches for how the player runs, in light mode" /></td>
    <td align="center"><img src="../docs/screenshots/player-dark.webp" width="368" alt="The window of the player: a DAC with the name Living room, and switches for how the player runs, in dark mode" /></td>
  </tr>
</table>

It opens from the start menu on Windows, or with a double click on the program, from the menu of your desktop on Linux, and with `./jsmusicdb-player window` everywhere. It says whether the player is connected, and has:

- **Audio devices**: check the ones to play on, and give each a name for **Play on**. More than one can play at the same time.
- **Start with the computer**: each time you sign in. The window stays closed then; the icon in the tray opens it.
- **Run in the background**: the player runs by itself, apart from the window, and plays on when you quit that. Without it, the player stops when you quit.
- **Minimise to the tray**: when you close or minimise the window, its icon stays in the tray. Click that to open the window, or choose **Quit** in its menu. A desktop without a tray, such as GNOME without an extension for it, has no icon: closing the window quits it there.
- **Update by itself**: see [Updates](#updates).

A player that already started with the computer before it had a window goes on as it was, in the background.

## Without the window

On a computer without a screen, use a terminal. Commands below start with `./jsmusicdb-player`, in the folder of the player; on Windows that is `.\jsmusicdb-player.exe`, and with a .deb or .rpm just `jsmusicdb-player`, in any folder.

```sh
./jsmusicdb-player
```

The first time, it asks for the address of your server, your account, the audio device and a name. Then it plays until you stop it with Ctrl+C. `./jsmusicdb-player --help` lists what else it can do.

## Start it with the computer

The window has a switch for it. In a terminal:

```sh
./jsmusicdb-player autostart
```

It starts at once, and each time you sign in. `autostart off` undoes that, and stops it. The player then runs in the background, without its window. Do it again when you move the folder.

On macOS, what it does is in `~/Library/Logs/jsmusicdb-player.log`. On Linux it is a service of systemd, and the mixer of your desktop gets the icon of JSMusicDB for a device that you [share](#share-the-device). On a computer without a screen, let it start without signing in: `loginctl enable-linger`.

## Updates

[CHANGELOG.md](CHANGELOG.md) says what is new in each version.

The player looks for a new version when it starts, and every six hours after that. It downloads it, checks that it is whole and that it runs, and puts it in the place of the old one. Your settings stay. The new version starts once nothing has played for half a minute; paused music counts as playing. On Windows it then goes on in the background, also when you started it in a terminal; `autostart off` stops it.

```sh
./jsmusicdb-player update       # now, while the player does not run
./jsmusicdb-player update off   # no longer by itself; `update on` undoes that
```

The window has a switch for it too. **A .deb or .rpm does not update itself**, because its files belong to your system. The window, and `jsmusicdb-player update`, say when there is a newer one; download and install that as you did the first time.

The folder of the player has to be one that you can write to. On Linux and macOS, mpv is updated by your system or Homebrew, not by the player. The player updates itself from version 0.4.0 on: an older one you replace by hand once more.

## More than one DAC

In the window, check more than one device. In a terminal:

```sh
./jsmusicdb-player add
```

Choose the other device and give it a name. Each device is in the list once, also when it can be shared. You need not sign in again. Start the player again after that: each device is in **Play on** under its own name, and they can play at the same time.

`./jsmusicdb-player remove` takes one away.

## Rename a device

In the window, change the name and choose **Save**. In a terminal:

```sh
./jsmusicdb-player rename
```

Choose the device and type its new name. The device need not be on. Start the player again after that. If it starts with the computer, `./jsmusicdb-player autostart` does so on Linux and macOS; on Windows, do `autostart off` before it. `./jsmusicdb-player rename "Old name" "New name"` asks nothing. This needs version 0.11.0 of the player, or later.

## Share the device

By default the device is **exclusive**: the player's alone while it plays. If you want to hear other programs too, make it **shared**, with the switch next to the device under **Play on** in JSMusicDB. Music that plays goes on after a short silence, and the player remembers it. The switch needs node-mp3stream 8.10 and JSMusicDB 5.10, or later.

Shared, the music plays:

- **Always gapless**, also between two tracks with another sample rate: the device stays open.
- **With ReplayGain**, so that all your music is about as loud. An album or a playlist of one album keeps its own differences, with the album gain; other tracks have their track gain. A track without ReplayGain plays 11 dB softer, as in the app. The player follows the ReplayGain preference of the app that plays on it, also when you change it while the music plays. That needs node-mp3stream 8.9 and JSMusicDB 5.9.3, or later; with older ones ReplayGain is always on.
- **With the equalizer and the balance** of the app, when you turn on **Use on** with the name of the device there, in **Preferences › Playback** while the music plays on it. That needs node-mp3stream 8.10 and JSMusicDB 5.10, or later. With the balance, surround music plays in stereo.
- **Not bit for bit**: the sound goes through the mixer of your system, which may resample it, and the volume of your system counts. What follows a track plays at the sample rate of the first one.

On Linux, the system can hold on to a device for some seconds after it was shared. The player waits up to 8 seconds for it. When the device stays in use, by the sound of another program for instance, the player goes back to shared and the app says why.

A device without a switch can be used in one way only. The default device of your system, for one, is always shared. The player looks for the two ways of a device when it starts: start it again with the device on if the switch is not there.

## Good to know

- Your password is only used to sign in, and is not kept. The sign-in is saved in your own account: in `~/.config/jsmusicdb-player` on Linux, `%APPDATA%\jsmusicdb-player` on Windows and `~/Library/Application Support/jsmusicdb-player` on macOS.
- **The device is the player's alone while it plays**, unless you [share it](#share-the-device). When another program uses it, the app says so. Choose another device for the sound of your system.
- **The volume of the player is always 100%.** Set it on the DAC or the amplifier. Turn that down before the first track.
- **ReplayGain, the equalizer and the balance** of the app only work on a device that you [share](#share-the-device): on one that is the player's alone they would change the sound.
- `./jsmusicdb-player devices` lists the audio devices.
- `JSMUSICDB_PLAYER_CONFIG` names another settings file, for a player with another account.
- **On Windows**, the device must allow programs to have it to themselves. That is on by default, in the advanced sound settings of the device.

## Uninstall

1. In its window, turn off **Start with the computer** and **Run in the background**. Or in a terminal: `./jsmusicdb-player autostart off`.
2. Stop the player if it still runs: **Quit** in the menu of its icon in the tray, or `autostart off` in a terminal.
3. Delete the folder of the player. On Windows, mpv is in it and goes with it; also delete `%APPDATA%\Microsoft\Windows\Start Menu\Programs\JSMusicDB player.lnk`. A package goes with `sudo apt remove jsmusicdb-player` or `sudo dnf remove jsmusicdb-player`. If you unpacked it yourself on Linux, also delete `~/.local/share/applications/jsmusicdb-player.desktop` and `~/.local/share/icons/hicolor/192x192/apps/JSMusicDB.png`.
4. Delete the folder with its settings and your sign-in: `~/.config/jsmusicdb-player` on Linux, `%APPDATA%\jsmusicdb-player` on Windows, `~/Library/Application Support/jsmusicdb-player` on macOS. There, also delete `~/Library/Logs/jsmusicdb-player.log`.

`brew uninstall mpv` removes mpv on macOS. On Linux, `sudo apt remove mpv` removes mpv, if nothing else uses it. If you turned on `loginctl enable-linger` only for the player, `loginctl disable-linger` undoes that.

## Privacy

The player has no analytics and no advertisements, and sends nothing to its maker. It connects to:

- **Your own JSMusicDB server**, at the address you gave: to sign in, to get your collection and the music, and to tell the app which devices there are and what they play.
- **GitHub**, when it starts and every six hours after that: to look for a new version and download it. That happens by itself, unless you turn it off in the window or with `./jsmusicdb-player update off`. It sends nothing about you or your music, but GitHub sees your IP address, as with any download. [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies to that.

Your settings and your sign-in stay on your computer, in the folder named under [Uninstall](#uninstall). Your password is not kept.

## Development

### Why Rust

Up to version 0.7.0 the player was written in TypeScript, with all of Node.js in the download. It runs all day, often on a small computer such as a Raspberry Pi, while mpv does the work of playing. Rust makes one small program that needs nothing else but mpv:

| On Linux x64                           | With Node.js | In Rust |
| -------------------------------------- | ------------ | ------- |
| The program                            | 150 MB       | 19 MB   |
| Memory, just started, with no music on | 88 MB        | 9 MB    |

Of those 19 MB, 12 are for the window. In the tray, with the window closed, there is a second process of about 9 MB; the open window takes about 120 MB more. Without the window there is only the player.

The sound is the same: that is mpv's work, before and now.

### Run it from its source

The player is written in [Rust](https://rustup.rs), 1.90 or later. With mpv in the `PATH`, it runs from its source:

```sh
cd player
cargo run
```

`cargo run -- setup` gives it a command. A player that runs from its source does not update itself. If you started an older one from its source with the computer, with Node.js, do `cargo run --release -- autostart` once.

`pnpm check:player` checks the format and the code, and runs the tests. With mpv installed, those also play noise through it and compare every bit of what comes out; GitHub does so on Linux and Windows.

`src/player.rs` decides what plays, `src/mpv.rs` runs mpv, `src/update.rs` gets a new version, `src/output.rs` switches a device between exclusive and shared, `src/receiver.rs` talks with the app through the server, as [the API](https://github.com/lucienimmink/node-mp3stream-openapi-spec) describes for a JSMusicDB window.

`src/keeper.rs` keeps the window (`src/window.rs`), the icon in the tray (`src/tray.rs`) and the player together. Each is a process of its own, so the player needs no screen, and the window takes no memory while it is closed.

`pnpm build:player` makes the program for your own system; its script needs Node.js 22 or later. On Linux, `node player/scripts/packages.mjs` then makes the .deb and the .rpm of it. GitHub makes it for Linux, Windows and macOS, and tries it there. Each system is released when it is done, with a file such as `player-linux.json` for the players there that update themselves. To release a version: raise it in `player/Cargo.toml`, run `cargo check` there so that `Cargo.lock` has it too, give what is under _Unreleased_ in `player/CHANGELOG.md` that version, push that, and then push the tag `player@` with that version.

A fix for one system needs no release of the others: the tag `player@0.12.2-windows` tests, builds and releases that version for Windows alone, and there are `-linux` and `-macos` too. Say in the changelog which system it is for. The others skip that version. That is for fixes only, so for a patch version: what is new comes with a minor or major version, for every system. Players up to 0.9 wait for the next release for all. A new version is not tested when it is pushed to main, but by its tag.
