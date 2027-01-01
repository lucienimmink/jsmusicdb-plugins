/**
 * Makes the program people download, for the system this runs on:
 *
 *   pnpm build:player
 *
 * It needs Rust (https://rustup.rs). On Windows mpv comes along. A Mac makes the
 * one for the other processor too, with PLAYER_ARCH=x64 or arm64.
 * The result is in dist/player: the folder, and that folder packed.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { arch, buildProgram, libraryLicenses, version } from './cargo.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const player = path.join(root, 'player');
const windows = process.platform === 'win32';
const mac = process.platform === 'darwin';
const system = windows ? 'windows' : mac ? 'macos' : 'linux';
const name = `jsmusicdb-player-${system}-${arch}`;
const dist = path.join(root, 'dist/player');
const folder = path.join(dist, name);
const program = path.join(folder, `jsmusicdb-player${windows ? '.exe' : ''}`);
// Windows' own tar knows zip; another can come first in the PATH
const tar = windows
  ? path.join(process.env.SystemRoot, 'System32', 'tar.exe')
  : 'tar';
const run = (file, args, options) =>
  execFileSync(file, args, { stdio: 'inherit', ...options });

/** A server can be away for a moment: that is no reason to fail a build. */
async function fetchFile(url, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(`${error.message}, once more`);
      await setTimeout(1000 * 2 ** attempt);
    }
  }
}

async function download(url, to, sha256) {
  const data = await fetchFile(url);
  const found = createHash('sha256').update(data).digest('hex');
  if (sha256 && found !== sha256)
    throw new Error(`${url} is not the file it was: ${found}`);
  await writeFile(to, data);
}

// on a Mac, the one for the other processor stays
await rm(mac ? folder : dist, { recursive: true, force: true });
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

if (windows) {
  const tag = 'v0.42.0';
  const mpv = 'https://github.com/mpv-player/mpv';
  const source = `https://raw.githubusercontent.com/mpv-player/mpv/${tag}`;
  const own = path.join(folder, 'mpv');
  await mkdir(own);
  const zip = path.join(dist, 'mpv.zip');
  // the other build needs the runtime of Visual C++, which not every Windows has
  await download(
    `${mpv}/releases/download/${tag}/mpv-${tag}-x86_64-w64-mingw32-full.zip`,
    zip,
    'c7d4ff6a67dd33659f71d81efa56335fea2213c7522fd67235f3abf0d9ea1dbd',
  );
  run(tar, ['-xf', zip, '-C', own, 'mpv.exe']);
  await download(
    `${source}/LICENSE.GPL`,
    path.join(own, 'LICENSE.GPL.txt'),
    'edaef632cbb643e4e7a221717a6c441a4c1a7c918e6e4d56debc3d8739b233f6',
  );
  await download(
    `${source}/Copyright`,
    path.join(own, 'Copyright.txt'),
    'bfe9ee4cceabcb8ecbfadf208d04156f73d801e6a57369a5606bb8341e204a23',
  );
  await writeFile(
    path.join(own, 'README.txt'),
    `mpv ${tag}, as its makers built it: a program of its own, which the player starts.
It is free software under the GNU General Public License, version 2 or later.

The program: ${mpv}/releases/tag/${tag}
Its source, and how it is built: ${mpv}/tree/${tag}
`,
  );
}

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

The first time it asks for your node-mp3stream server, your account and your DAC.
In JSMusicDB, choose the player under Play on.

Turn your amplifier down before the first track: the volume is always 100%.

In a terminal in this folder:
  ${start} autostart   starts it with the computer
  ${start} update      gets the newest version; it also does so by itself
  ${start} --help      says what else it can do

https://github.com/lucienimmink/jsmusicdb-plugins/tree/main/player
`,
);

const packed = `${name}.${windows ? 'zip' : 'tar.gz'}`;
run(tar, [windows ? '-acf' : '-czf', packed, name], { cwd: dist });
console.log(`Made dist/player/${packed}`);
