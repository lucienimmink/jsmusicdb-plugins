# The player

A program that plays [JSMusicDB](https://github.com/lucienimmink/JSMusicDB) on a DAC. It runs on the computer the DAC is connected to, without a screen; the app on your phone or in your browser is the remote control.

It is not a plugin you upload: a plugin runs in the browser, which cannot play straight to a DAC. You start this one on the computer itself.

- **Gapless**: the next track is ready before the current one ends, also for an album in one file with a cue sheet.
- **At the file's own sample rate**: the device switches with the music. No mixer, no resampling, no volume control and no ReplayGain in between.
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.

Between two tracks with another sample rate the device switches, which takes a moment of silence.

> An early version, tested on Linux with a DAC. **Windows and macOS are experimental**: nobody has listened to it there with a DAC yet.

You need a [node-mp3stream](https://github.com/lucienimmink/node-mp3stream) server, 8.2 or later, and an account on it.

## Install it

The first time the player starts, it asks for the address of your server, your account, the audio device and a name. After that, choose it in JSMusicDB under **Play on**, signed in with the same account.

**Turn your amplifier down before the first track**: the volume is always 100%.

### Windows

1. Download [jsmusicdb-player-windows-x64.zip](https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-windows-x64.zip) and unpack it to a folder where it can stay.
2. Start `jsmusicdb-player.exe`. Windows does not know its maker, and warns: choose **More info** and then **Run anyway**.

### macOS

In Terminal, with [Homebrew](https://brew.sh/):

```sh
brew install mpv
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-macos-arm64.tar.gz | tar xz
cd jsmusicdb-player-macos-arm64
./jsmusicdb-player
```

On a Mac with an Intel processor it is `macos-x64` in place of `macos-arm64`. Downloaded with a browser, macOS stops it: allow it in System Settings › Privacy & Security.

### Linux

```sh
sudo apt install mpv   # or what your system uses; 0.37 or later
curl -L https://github.com/lucienimmink/jsmusicdb-plugins/releases/download/player/jsmusicdb-player-linux-x64.tar.gz | tar xz
cd jsmusicdb-player-linux-x64
./jsmusicdb-player
```

On a Raspberry Pi with a 64-bit system it is `linux-arm64` in place of `linux-x64`.

## Start it with the computer

```sh
./jsmusicdb-player autostart
```

It starts at once, and each time you sign in. `autostart off` undoes that. On Windows, open a terminal in the folder and type `.\jsmusicdb-player.exe autostart`. Do it again when you move the folder.

On Linux it is a service of systemd. On a computer without a screen, let it start without signing in: `loginctl enable-linger`.

## More than one DAC

```sh
./jsmusicdb-player add
```

Choose the other device and give it a name. You need not sign in again. Start the player again after that: each device is in **Play on** under its own name, and they can play at the same time.

`add` with a device that is there already gives it another name, and `./jsmusicdb-player remove` takes one away.

## Good to know

- Your password is only used to sign in, and is not kept. The sign-in is saved in your own account: in `~/.config/jsmusicdb-player` on Linux, `%APPDATA%\jsmusicdb-player` on Windows and `~/Library/Application Support/jsmusicdb-player` on macOS.
- **The device is the player's alone while it plays.** When another program uses it, the app says so. Choose another device for the sound of your system.
- **The volume is always 100%.** Set it on the DAC or the amplifier. Turn that down before the first track.
- **The equalizer, the balance and ReplayGain** of the app do not work on the player: they would change the sound.
- `./jsmusicdb-player devices` lists the audio devices.
- `JSMUSICDB_PLAYER_CONFIG` names another settings file, for a player with another account.
- **On Windows**, the device must allow programs to have it to themselves. That is on by default, in the advanced sound settings of the device.

## Development

With [Node.js](https://nodejs.org/) 24 or later and mpv in the `PATH`, it runs from its source:

```sh
pnpm install
pnpm check:player
node player/src/main.ts
```

With mpv installed, the tests also play noise through it and compare every bit of what comes out; GitHub does so on Linux, Windows and macOS.

The player has no dependencies of its own. `src/player.ts` decides what plays, `src/mpv.ts` runs mpv, `src/receiver.ts` talks with the app through the server, as [the API](https://github.com/lucienimmink/node-mp3stream-openapi-spec) describes for a JSMusicDB window.

`pnpm build:player` makes the program for your own system, with Node.js 26 or later. GitHub makes it for all of them, and tries it there. To release a version: raise it in `player/package.json`, push that, and then push the tag `player@` with that version.
