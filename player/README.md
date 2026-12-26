# The player

A program that plays [JSMusicDB](https://github.com/lucienimmink/JSMusicDB) on a DAC. It runs on the computer the DAC is connected to, without a screen; the app on your phone or in your browser is the remote control.

It is not a plugin you upload: a plugin runs in the browser, which cannot play straight to a DAC. You start this one on the computer itself.

- **Gapless**: the next track is ready before the current one ends, also for an album in one file with a cue sheet.
- **At the file's own sample rate**: the device switches with the music. No mixer, no resampling, no volume control and no ReplayGain in between.
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.

Between two tracks with another sample rate the device switches, which takes a moment of silence.

> An early version. It is tested on Linux. It is written for Windows and macOS too, but not tried there yet.

## What you need

- A [node-mp3stream](https://github.com/lucienimmink/node-mp3stream) server, 8.2 or later, and an account on it
- [Node.js](https://nodejs.org/) 24 or later
- [mpv](https://mpv.io/) 0.38 or later, in the `PATH`

## Set up

```sh
node src/main.ts setup
```

Do this in the `player` folder of this repository. It asks for the address of your server, your account, the audio device and a name. Your password is only used to sign in, and is not kept. The sign-in is saved in a file only you can read, in `~/.config/jsmusicdb-player` on Linux.

Then start it:

```sh
node src/main.ts
```

In JSMusicDB, signed in with the same account, choose the player under **Play on**.

## Good to know

- **The device is the player's alone while it plays.** When another program uses it, the app says so. On Linux, choose another device for the sound of your system.
- **The volume is always 100%.** Set it on the DAC or the amplifier. Turn that down before the first track.
- **The equalizer, the balance and ReplayGain** of the app do not work on the player: they would change the sound.
- `node src/main.ts devices` lists the audio devices.
- `JSMUSICDB_PLAYER_CONFIG` names another settings file, for a second player on the same computer.

## Start it with the computer (Linux)

Save this as `~/.config/systemd/user/jsmusicdb-player.service`, with the right folder:

```ini
[Unit]
Description=JSMusicDB player
After=network-online.target

[Service]
ExecStart=/usr/bin/env node %h/jsmusicdb-plugins/player/src/main.ts
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
```

```sh
systemctl --user enable --now jsmusicdb-player
loginctl enable-linger   # also when nobody is signed in
```

## Development

```sh
pnpm install
pnpm check:player
```

The player has no dependencies of its own. `src/player.ts` decides what plays, `src/mpv.ts` runs mpv, `src/receiver.ts` talks with the app through the server, as [the API](https://github.com/lucienimmink/node-mp3stream-openapi-spec) describes for a JSMusicDB window.
