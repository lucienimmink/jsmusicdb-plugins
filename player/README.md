# The player

A program that plays [JSMusicDB](https://github.com/lucienimmink/JSMusicDB) on a DAC. It runs on the computer the DAC is connected to, without a screen; the app on your phone or in your browser is the remote control.

It is not a plugin you upload: a plugin runs in the browser, which cannot play straight to a DAC. You start this one on the computer itself.

- **Gapless**: the next track is ready before the current one ends, also for an album in one file with a cue sheet.
- **At the file's own sample rate**: the device switches with the music. No mixer, no resampling, no volume control, no equalizer and no ReplayGain in between, unless you [share the device](#share-the-device).
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.
- **Keeps itself up to date**: a new version starts once nothing plays.

Between two tracks with another sample rate the device switches, which takes a moment of silence. [Share the device](#share-the-device) if you would rather have no silence there either.

> An early version, tested on Linux and Windows with a DAC. **macOS is experimental**: nobody has listened to it there with a DAC yet.

You need a [node-mp3stream](https://github.com/lucienimmink/node-mp3stream) server, 8.2 or later, and an account on it.

## Contents

- [Install it](#install-it)
- [Start it with the computer](#start-it-with-the-computer)
- [Updates](#updates)
- [More than one DAC](#more-than-one-dac)
- [Rename a device](#rename-a-device)
- [Share the device](#share-the-device)
- [Good to know](#good-to-know)
- [Uninstall](#uninstall)
- [Code signing policy](#code-signing-policy)
- [Development](#development)

## Install it

The first time the player starts, it asks for the address of your server, your account, the audio device and a name. After that, choose it in JSMusicDB under **Play on**, signed in with the same account.

**Turn your amplifier down before the first track**: the volume is always 100%.

### Windows

1. Download [jsmusicdb-player-windows-x64.zip](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-windows-x64.zip) and unpack it to a folder where it can stay.
2. Start `jsmusicdb-player.exe`. Windows does not know its maker, and warns: choose **More info** and then **Run anyway**.

### Linux

```sh
sudo apt install mpv   # or what your system uses; 0.37 or later
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-x64.tar.gz | tar xz
cd jsmusicdb-player-linux-x64
./jsmusicdb-player
```

On a Raspberry Pi with a 64-bit system it is `linux-arm64` in place of `linux-x64`.

### macOS

For a Mac with Apple silicon. With [Homebrew](https://brew.sh/), in Terminal:

```sh
brew install mpv
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-macos-arm64.tar.gz | tar xz
cd jsmusicdb-player-macos-arm64
./jsmusicdb-player
```

There is none for a Mac with an Intel processor, for which Homebrew no longer makes mpv. Download it this way and not with your browser: the program is not signed with an Apple account, and macOS refuses such a program from a browser.

A new version for macOS can come some time after the one for the other systems.

## Start it with the computer

```sh
./jsmusicdb-player autostart
```

It starts at once, and each time you sign in. `autostart off` undoes that. On Windows, open a terminal in the folder and type `.\jsmusicdb-player.exe autostart`. Do it again when you move the folder.

On macOS, what it does is in `~/Library/Logs/jsmusicdb-player.log`. On Linux it is a service of systemd, and the mixer of your desktop gets the icon of JSMusicDB for a device that you [share](#share-the-device). On a computer without a screen, let it start without signing in: `loginctl enable-linger`.

## Updates

[CHANGELOG.md](CHANGELOG.md) says what is new in each version.

The player looks for a new version when it starts, and every six hours after that. It downloads it, checks that it is whole and that it runs, and puts it in the place of the old one. Your settings stay. The new version starts once nothing has played for half a minute; paused music counts as playing. On Windows it does so in a new, minimised window.

```sh
./jsmusicdb-player update       # now, while the player does not run
./jsmusicdb-player update off   # no longer by itself; `update on` undoes that
```

The folder of the player has to be one that you can write to. On Linux and macOS, mpv is updated by your system or Homebrew, not by the player. The player updates itself from version 0.4.0 on: an older one you replace by hand once more.

## More than one DAC

```sh
./jsmusicdb-player add
```

Choose the other device and give it a name. Each device is in the list once, also when it can be shared. You need not sign in again. Start the player again after that: each device is in **Play on** under its own name, and they can play at the same time.

`./jsmusicdb-player remove` takes one away.

## Rename a device

```sh
./jsmusicdb-player rename
```

Choose the device and type its new name. The device need not be on. Start the player again after that. If it starts with the computer, `./jsmusicdb-player autostart` does so on Linux and macOS; on Windows, close its window first. `./jsmusicdb-player rename "Old name" "New name"` asks nothing. This needs version 0.11.0 of the player, or later.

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

1. If it starts with the computer, undo that in the folder of the player: `./jsmusicdb-player autostart off`, or `.\jsmusicdb-player.exe autostart off` on Windows.
2. Stop the player if it still runs. On Windows, close its window.
3. Delete the folder of the player. On Windows, mpv is in it and goes with it.
4. Delete the folder with its settings and your sign-in: `~/.config/jsmusicdb-player` on Linux, `%APPDATA%\jsmusicdb-player` on Windows, `~/Library/Application Support/jsmusicdb-player` on macOS. There, also delete `~/Library/Logs/jsmusicdb-player.log`.

`brew uninstall mpv` removes mpv on macOS. On Linux, `sudo apt remove mpv` removes mpv, if nothing else uses it. If you turned on `loginctl enable-linger` only for the player, `loginctl disable-linger` undoes that.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

**The Windows program is not signed yet**: this project is applying for it. Once it is, this holds:

- Only `jsmusicdb-player.exe` is signed. GitHub Actions builds it from the source in this repository. The mpv in the download is the work of [its own project](https://mpv.io/), and is not signed with this certificate.
- Committer, reviewer and approver: [Lucien Immink](https://github.com/lucienimmink), who approves the signing of each release by hand.

### Privacy

The player has no analytics and no advertisements, and sends nothing to its maker. It connects to:

- **Your own JSMusicDB server**, at the address you gave: to sign in, to get your collection and the music, and to tell the app which devices there are and what they play.
- **GitHub**, when it starts and every six hours after that: to look for a new version and download it. That happens by itself, unless you turn it off with `./jsmusicdb-player update off`. It sends nothing about you or your music, but GitHub sees your IP address, as with any download. [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies to that.

Your settings and your sign-in stay on your computer, in the folder named under [Uninstall](#uninstall). Your password is not kept.

## Development

### Why Rust

Up to version 0.7.0 the player was written in TypeScript, with all of Node.js in the download. It runs all day, often on a small computer such as a Raspberry Pi, while mpv does the work of playing. Rust makes one small program that needs nothing else but mpv:

| On Linux x64                           | With Node.js | In Rust |
| -------------------------------------- | ------------ | ------- |
| The program                            | 150 MB       | 7 MB    |
| Memory, just started, with no music on | 88 MB        | 6 MB    |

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

`pnpm build:player` makes the program for your own system; its script needs Node.js 22 or later. GitHub makes it for Linux, Windows and macOS, and tries it there. Each system is released when it is done, with a file such as `player-linux.json` for the players there that update themselves. To release a version: raise it in `player/Cargo.toml`, run `cargo check` there so that `Cargo.lock` has it too, give what is under _Unreleased_ in `player/CHANGELOG.md` that version, push that, and then push the tag `player@` with that version.
