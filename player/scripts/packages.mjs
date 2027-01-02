/**
 * Makes a .deb and a .rpm of what build.mjs made, on Linux:
 *
 *   pnpm build:player && node player/scripts/packages.mjs
 *
 * It needs dpkg-deb and rpmbuild: on Debian and Ubuntu, `apt install rpm`.
 */
import { execFileSync } from 'node:child_process';
import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { version } from './cargo.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const dist = path.join(root, 'dist/player');
const name = `jsmusicdb-player-linux-${process.arch}`;
const folder = path.join(dist, name);
const work = path.join(dist, 'packages');
const files = path.join(work, 'files');
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });

const arch = {
  x64: { deb: 'amd64', rpm: 'x86_64' },
  arm64: { deb: 'arm64', rpm: 'aarch64' },
}[process.arch];
const page = 'https://github.com/lucienimmink/jsmusicdb-plugins';
const summary = 'Plays JSMusicDB on a DAC';
const about = `Plays the music of your node-mp3stream server on a DAC, gapless and at the
file's own sample rate. JSMusicDB on your phone or in your browser is the remote
control.`;
/** The player uses what came with 0.37. */
const mpv = '0.37';

await rm(work, { recursive: true, force: true });

// what both put on the system: where it goes, and what may be run
const docs = 'usr/share/doc/jsmusicdb-player';
for (const [from, to, mode = 0o644] of [
  [path.join(folder, 'jsmusicdb-player'), 'usr/bin/jsmusicdb-player', 0o755],
  [
    path.join(root, 'player/assets/icon.png'),
    'usr/share/icons/hicolor/192x192/apps/jsmusicdb-player.png',
  ],
  [path.join(folder, 'LICENSE.txt'), `${docs}/copyright`],
  [path.join(folder, 'LICENSE-libraries.txt'), `${docs}/LICENSE-libraries.txt`],
  [path.join(folder, 'CHANGELOG.md'), `${docs}/CHANGELOG.md`],
]) {
  const target = path.join(files, to);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(from, target);
  await chmod(target, mode);
}
const entry = path.join(
  files,
  'usr/share/applications/jsmusicdb-player.desktop',
);
await mkdir(path.dirname(entry), { recursive: true });
await writeFile(
  entry,
  `[Desktop Entry]
Type=Application
Name=JSMusicDB player
Comment=${summary}
Exec=jsmusicdb-player window
Icon=jsmusicdb-player
Terminal=false
Categories=AudioVideo;Audio;
StartupWMClass=jsmusicdb-player
`,
  { mode: 0o644 },
);

async function deb() {
  const program = path.join(files, 'usr/bin/jsmusicdb-player');
  // the newest it asks for of the C library is that of the system it is made on
  const [libc] = (await readFile(program, 'latin1'))
    .match(/GLIBC_2\.\d+/g)
    .map(text => Number(text.split('.')[1]))
    .sort((a, b) => b - a);
  const size = Math.ceil((await stat(program)).size / 1024);
  // without a screen it needs nothing of what the window draws with
  const control = `Package: jsmusicdb-player
Version: ${version}
Architecture: ${arch.deb}
Maintainer: JSMusicDB (${page})
Installed-Size: ${size}
Depends: libc6 (>= 2.${libc}), libgcc-s1, mpv (>= ${mpv})
Recommends: libegl1, libgl1, libwayland-client0, libwayland-egl1, libx11-6, libx11-xcb1, libxcursor1, libxi6, libxkbcommon0, libxkbcommon-x11-0, libxrandr2
Section: sound
Priority: optional
Homepage: ${page}/tree/main/player
Description: ${summary}
${about.replace(/^/gm, ' ')}
`;
  const tree = path.join(work, 'deb');
  run('cp', ['-a', files, tree]);
  await mkdir(path.join(tree, 'DEBIAN'), { mode: 0o755 });
  await writeFile(path.join(tree, 'DEBIAN/control'), control);
  run('chmod', ['-R', 'go-w', tree]);
  run('dpkg-deb', [
    '--root-owner-group',
    '-Zxz',
    '--build',
    tree,
    path.join(dist, `${name}.deb`),
  ]);
}

async function rpm() {
  const libraries = [
    'libEGL.so.1',
    'libGL.so.1',
    'libwayland-client.so.0',
    'libwayland-egl.so.1',
    'libX11.so.6',
    'libX11-xcb.so.1',
    'libXcursor.so.1',
    'libXi.so.6',
    'libxkbcommon.so.0',
    'libxkbcommon-x11.so.0',
  ];
  // what it needs of the C library, rpmbuild finds by itself
  const spec = `%global debug_package %{nil}
%global _build_id_links none
%global __os_install_post %{nil}
Name: jsmusicdb-player
Version: ${version}
Release: 1
Summary: ${summary}
License: MIT
URL: ${page}/tree/main/player
Requires: mpv >= ${mpv}
${libraries.map(library => `Recommends: ${library}()(64bit)`).join('\n')}

%description
${about}

%install
cp -a "${files}/." "%{buildroot}/"

%files
%defattr(-,root,root)
/usr/bin/jsmusicdb-player
/usr/share/applications/jsmusicdb-player.desktop
/usr/share/icons/hicolor/192x192/apps/jsmusicdb-player.png
%doc /usr/share/doc/jsmusicdb-player
`;
  const top = path.join(work, 'rpm');
  await mkdir(top);
  const file = path.join(work, 'player.spec');
  await writeFile(file, spec);
  run('rpmbuild', [
    '-bb',
    '--quiet',
    '--target',
    arch.rpm,
    '--define',
    `_topdir ${top}`,
    '--define',
    '_rpmfilename result.rpm',
    file,
  ]);
  await copyFile(
    path.join(top, 'RPMS/result.rpm'),
    path.join(dist, `${name}.rpm`),
  );
}

await deb();
await rpm();
await rm(work, { recursive: true, force: true });
console.log(`Made dist/player/${name}.deb and .rpm`);
