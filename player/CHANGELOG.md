# Changelog of the player

What changed for those who use [the player](https://github.com/lucienimmink/jsmusicdb-plugins/tree/main/player), in the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). JSMusicDB itself has [its own](https://github.com/lucienimmink/JSMusicDB/blob/main/docs/CHANGELOG.md).

## [Unreleased]

## [0.12.3] - 2027-01-02

For Windows only.

### Fixed

- **On Windows, "The request is not supported (os error 50)"** when the player runs in the background or with its window. It could also keep the player from finding your devices and from updating itself. If you have 0.12.1 or 0.12.2 and it does not update, do `.\jsmusicdb-player.exe autostart off` and then `.\jsmusicdb-player.exe update` in a terminal, or download it again.

## [0.12.2] - 2027-01-02

For Windows only: on Linux the player is in the menu already.

### Added

- **On Windows, the player is in the start menu** once you have opened its window, as **JSMusicDB player**. If you move its folder, open it there once.

## [0.12.1] - 2027-01-02

### Changed

- **On Windows, `autostart off` also stops the player**, as it does on Linux and macOS.

### Fixed

- **On Windows, no terminal stays open** when the player starts with the computer, runs in the background or has updated itself. If it starts with the computer already, you need not do anything after the update.

## [0.12.0] - 2027-01-02

### Added

- **A window for the settings**: sign in, choose your DACs and their names, and choose whether the player starts with the computer, runs in the background and updates itself. On Windows, a double click on the program opens it. Elsewhere it is `jsmusicdb-player window`, and on Linux it is in the menu of your desktop from then on.
- **An icon in the tray**, where the window goes when you close or minimise it. A desktop without a tray does without.
- **A .deb and a .rpm for Linux**, which bring mpv along. They do not update themselves: the window says when there is a new version.

A player without a screen works as before, with the same commands.

### Changed

- The program is larger: 19 MB instead of 7 MB on Linux. Without the window it takes 9 MB of memory, where it was 6 MB.

### Fixed

- Signing in again with `setup` turned updates back on for those who had turned them off.
- When the connection was lost after a while, the log did not always say so.

## [0.11.0] - 2027-01-01

### Added

- **`jsmusicdb-player rename`** gives a device another name, also while it is off. Before, you had to `add` it once more, with the device on.

## [0.10.0] - 2027-01-01

### Changed

- **A shared device plays as "JSMusicDB" in the mixer of your system**, with the title of the track, where it said "mpv". If you turned mpv down in that mixer, do that once more for JSMusicDB: **it starts at the full volume**.
- On Linux, `autostart` adds the icon of JSMusicDB for that mixer. If the player starts with the computer already, do `./jsmusicdb-player autostart` once more to get it.

## [0.9.0] - 2027-01-01

### Added

- **A download for macOS, as an experiment**, for a Mac with Apple silicon: see [how to install it](https://github.com/lucienimmink/jsmusicdb-plugins/tree/main/player#macos). Nobody has listened to it with a DAC yet. It needs mpv from Homebrew.

## [0.8.1] - 2027-01-01

### Added

- The program has the icon of JSMusicDB on Windows.

### Fixed

- **On Windows it starts without `VCRUNTIME140.dll`**, which not every computer has. The mpv that comes along needed it too, and is another build of the same version now. That one is larger: the download is about 70 MB in place of 30 MB.

## [0.8.0] - 2027-01-01

### Changed

- **Much smaller and lighter**: the player is written in Rust now, without Node.js in it. On Linux the program is 7 MB in place of 150 MB, and it needs far less memory. It does the same as before, and an older player updates itself to this one, with your settings.
- On Linux it needs a system with glibc 2.39 or later, such as Ubuntu 24.04 or Debian 13. On an older one, the player you have stays as it is.
- A player that runs from its source needs Rust in place of Node.js: see [Development](https://github.com/lucienimmink/jsmusicdb-plugins/tree/main/player#development).

## [0.7.0] - 2026-12-30

### Added

- **The app shows how much of the track has loaded**, in the seek bar, as it does for music that plays in the browser. It needs node-mp3stream 9.1 and a JSMusicDB later than 5.15.0.

## [0.6.1] - 2026-12-28

### Changed

- **From shared to exclusive takes a moment, not 5 seconds**, on Linux with PipeWire. The player asks it to let go of the device at once, unless another program plays on it. It needs `pactl`, which most systems have.

## [0.6.0] - 2026-12-28

### Added

- **Switch between exclusive and shared in the app**, under Play on. Exclusive, the device is the player's alone and gets every bit as it is; shared, other programs can use it too. Music that plays goes on after a short silence, and the player remembers your choice. When the device is in use by another program, the player goes back to how it was and the app says why. It needs node-mp3stream 8.10 and JSMusicDB 5.10.
- **The equalizer and the balance of the app** on a shared device, also when you change them while the music plays. Turn on **Use on** with the name of the device in Preferences › Playback of the app. It needs node-mp3stream 8.10 and JSMusicDB 5.10. A device that is the player's alone still gets every bit as it is.

### Changed

- **Each device is in the list once.** `setup` and `add` no longer ask whether to share it. A device that you had twice, exclusive and shared, becomes one the next time the player starts with the device on: it keeps the name and the settings of the exclusive one.

### Fixed

- On a shared device, the tracks after one in mono played in mono too.

## [0.5.0] - 2026-12-28

### Changed

- **A shared device follows the ReplayGain preference of the app** that plays on it, also when you change it while the music plays. It needs node-mp3stream 8.9 and JSMusicDB 5.9.3; with an older one ReplayGain stays on, as it was.

## [0.4.0] - 2026-12-28

### Added

- **The player updates itself.** It looks for a new version when it starts and every six hours, checks it and puts it in the place of the old one. The new version starts once nothing plays. An older player you replace by hand once more.
- **`update`** gets the newest version at once, while the player does not run. `update off` stops the player from doing it by itself, and `update on` undoes that.
- This changelog, also in the download.

## [0.3.0] - 2026-12-28

### Added

- **ReplayGain on a shared device**, so that all your music is about as loud: the album gain for an album, the track gain for other tracks. Your music plays softer there than before. A device that is the player's alone still gets every bit as it is.

## [0.2.0] - 2026-12-28

### Added

- **Share the device with other programs**: `setup` and `add` ask for it. The sound goes through the mixer of your system then, and is always gapless, also between two tracks with another sample rate.
- `devices` lists the devices to share too.

## [0.1.2] - 2026-12-26

### Removed

- **No download for macOS any more**: it could not be built reliably. The player still runs there from its source. Nothing else changed; 0.1.1 was never released.

## [0.1.0] - 2026-12-26

The first version, for Windows, macOS and Linux, also on ARM such as a Raspberry Pi.

### Added

- **Plays JSMusicDB on a DAC**, with the app as its remote control, under _Play on_: gapless, at the file's own sample rate, and without a change to the sound.
- **Goes on by itself**: it has the playlist, so the phone can go to sleep.
- **More than one DAC**, each with a name of its own: `add` and `remove`.
- **Starts with the computer**: `autostart`.

[Unreleased]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.12.3...main
[0.12.3]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.12.2...player@0.12.3
[0.12.2]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.12.1...player@0.12.2
[0.12.1]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.12.0...player@0.12.1
[0.12.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.11.0...player@0.12.0
[0.11.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.10.0...player@0.11.0
[0.10.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.9.0...player@0.10.0
[0.9.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.8.1...player@0.9.0
[0.8.1]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.8.0...player@0.8.1
[0.8.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.7.0...player@0.8.0
[0.7.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.6.1...player@0.7.0
[0.6.1]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.6.0...player@0.6.1
[0.6.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.5.0...player@0.6.0
[0.5.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.4.0...player@0.5.0
[0.4.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.3.0...player@0.4.0
[0.3.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.2.0...player@0.3.0
[0.2.0]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.1.2...player@0.2.0
[0.1.2]: https://github.com/lucienimmink/jsmusicdb-plugins/compare/player@0.1.0...player@0.1.2
[0.1.0]: https://github.com/lucienimmink/jsmusicdb-plugins/releases/tag/player@0.1.0
