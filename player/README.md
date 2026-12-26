# The player

A program that plays [JSMusicDB](https://github.com/lucienimmink/JSMusicDB) on a DAC. It runs on the computer the DAC is connected to, without a screen; the app on your phone or in your browser is the remote control.

It is not a plugin you upload: a plugin runs in the browser, which cannot play straight to a DAC. You start this one on the computer itself.

- **Gapless**: the next track is ready before the current one ends, also for an album in one file with a cue sheet.
- **At the file's own sample rate**: the device switches with the music. No mixer, no resampling, no volume control and no ReplayGain in between.
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.

Between two tracks with another sample rate the device switches, which takes a moment of silence.

> An early version, tested on Linux with a DAC. **Windows and macOS are experimental**: nobody has listened to it there with a DAC yet.

## What you need

- A [node-mp3stream](https://github.com/lucienimmink/node-mp3stream) server, 8.2 or later, and an account on it
- [Node.js](https://nodejs.org/) 24 or later
- [mpv](https://mpv.io/) 0.37 or later, in the `PATH`:

| System  | Install mpv                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------ |
| Linux   | from your distribution, such as `sudo apt install mpv`                                                                   |
| Windows | `choco install mpvio` ([Chocolatey](https://chocolatey.org/)) or `scoop install extras/mpv` ([Scoop](https://scoop.sh/)) |
| macOS   | `brew install mpv` ([Homebrew](https://brew.sh/))                                                                        |

## Set up

```sh
node src/main.ts setup
```

Do this in the `player` folder of this repository. It asks for the address of your server, your account, the audio device and a name. Your password is only used to sign in, and is not kept. The sign-in is saved in a file in your own account: in `~/.config/jsmusicdb-player` on Linux, `%APPDATA%\jsmusicdb-player` on Windows and `~/Library/Application Support/jsmusicdb-player` on macOS.

Then start it:

```sh
node src/main.ts
```

In JSMusicDB, signed in with the same account, choose the player under **Play on**.

## More than one DAC

```sh
node src/main.ts add
```

Choose the other device and give it a name. You need not sign in again. Start the player again after that: each device is in **Play on** under its own name, and they can play at the same time.

`add` with a device that is there already gives it another name, and `node src/main.ts remove` takes one away.

## Good to know

- **The device is the player's alone while it plays.** When another program uses it, the app says so. Choose another device for the sound of your system.
- **The volume is always 100%.** Set it on the DAC or the amplifier. Turn that down before the first track.
- **The equalizer, the balance and ReplayGain** of the app do not work on the player: they would change the sound.
- `node src/main.ts devices` lists the audio devices.
- `JSMUSICDB_PLAYER_CONFIG` names another settings file, for a player with another account.
- **On Windows**, the device must allow programs to have it to themselves. That is on by default, in the advanced sound settings of the device.

## Start it with the computer

### Linux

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

### Windows

In PowerShell, with the right folder:

```powershell
$action = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument 'src\main.ts' -WorkingDirectory "$HOME\jsmusicdb-plugins\player"
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit 0 -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'JSMusicDB player' -Action $action -Trigger $trigger -Settings $settings
```

It starts when you sign in, in a window of its own. `Unregister-ScheduledTask -TaskName 'JSMusicDB player'` undoes it.

### macOS

Save this as `~/Library/LaunchAgents/com.jsmusicdb.player.plist`, with the right folders. `which node` and `which mpv` say where those are:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.jsmusicdb.player</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/node</string>
    <string>/Users/you/jsmusicdb-plugins/player/src/main.ts</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
</dict>
</plist>
```

```sh
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.jsmusicdb.player.plist
```

## Development

```sh
pnpm install
pnpm check:player
```

With mpv installed, the tests also play noise through it and compare every bit of what comes out; GitHub does so on Linux, Windows and macOS.

The player has no dependencies of its own. `src/player.ts` decides what plays, `src/mpv.ts` runs mpv, `src/receiver.ts` talks with the app through the server, as [the API](https://github.com/lucienimmink/node-mp3stream-openapi-spec) describes for a JSMusicDB window.
