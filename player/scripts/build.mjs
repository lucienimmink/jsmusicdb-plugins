/**
 * Makes the program people download, for the system this runs on:
 *
 *   pnpm build:player
 *
 * It needs Rust (https://rustup.rs). On Windows mpv comes along.
 * The result is in dist/player: the folder, and that folder packed.
 */
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildProgram, libraryLicenses, version } from './cargo.mjs';
import { tar, windowsMpv } from './mpv.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const player = path.join(root, 'player');
const windows = process.platform === 'win32';
const mac = process.platform === 'darwin';
const system = windows ? 'windows' : mac ? 'macos' : 'linux';
const name = `jsmusicdb-player-${system}-${process.arch}`;
const dist = path.join(root, 'dist/player');
const folder = path.join(dist, name);
const program = path.join(folder, `jsmusicdb-player${windows ? '.exe' : ''}`);
const run = (file, args, options) =>
  execFileSync(file, args, { stdio: 'inherit', ...options });

await rm(dist, { recursive: true, force: true });
await mkdir(folder, { recursive: true });

await buildProgram(program);

await copyFile(
  path.join(player, 'CHANGELOG.md'),
  path.join(folder, 'CHANGELOG.md'),
);
await copyFile(path.join(root, 'LICENSE'), path.join(folder, 'LICENSE.txt'));
await writeFile(
  path.join(folder, 'LICENSE-libraries.txt'),
  await libraryLicenses(),
);

if (windows) await windowsMpv(path.join(folder, 'mpv'));

if (windows)
  for (const file of [program, path.join(folder, 'mpv', 'mpv.exe')]) {
    const needs = /(vcruntime|msvcp)[\d_]+\.dll/i.exec(
      await readFile(file, 'latin1'),
    );
    if (needs)
      throw new Error(
        `${file} needs ${needs[0]}, which not every Windows has.`,
      );
  }

const start = windows ? '.\\jsmusicdb-player.exe' : './jsmusicdb-player';
const how = windows
  ? 'Unpack the whole folder to where it can stay, and start jsmusicdb-player.exe.'
  : `Put this folder where it can stay. The player needs mpv:
  ${mac ? 'brew install mpv' : 'sudo apt install mpv   (or what your system uses)'}
Then, in a terminal in this folder:
  ${start}`;
await writeFile(
  path.join(folder, 'README.txt'),
  `JSMusicDB player ${version}

${how}

${
  windows
    ? 'A window opens. There you sign in to your node-mp3stream server, and choose your DAC.'
    : 'The first time it asks for your node-mp3stream server, your account and your DAC.'
}
In JSMusicDB, choose the player under Play on.

Turn your amplifier down before the first track: the volume is always 100%.

In a terminal in this folder:
  ${start} window      opens a window with the settings
  ${start} autostart   starts it with the computer
  ${start} update      gets the newest version; it also does so by itself
  ${start} --help      says what else it can do

https://github.com/lucienimmink/jsmusicdb-plugins/tree/main/player
`,
);

const packed = `${name}.${windows ? 'zip' : 'tar.gz'}`;
run(tar, [windows ? '-acf' : '-czf', packed, name], { cwd: dist });
console.log(`Made dist/player/${packed}`);
