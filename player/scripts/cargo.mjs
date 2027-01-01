/** What Cargo knows of the player, and makes of it. */
import { execFileSync } from 'node:child_process';
import { copyFile, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const player = path.resolve(import.meta.dirname, '..');
const cargo = (args, options) =>
  execFileSync('cargo', args, {
    cwd: player,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
const metadata = (...args) =>
  JSON.parse(cargo(['metadata', '--format-version=1', '--locked', ...args]));

const { packages, target_directory: target } = metadata('--no-deps');
export const { version } = packages[0];

/** One Mac makes the program for both kinds: PLAYER_ARCH=x64 or arm64. */
export const arch = process.env.PLAYER_ARCH || process.arch;
if (arch !== process.arch && process.platform !== 'darwin')
  throw new Error('Only a Mac makes the program for another processor.');
const triple =
  arch === process.arch
    ? undefined
    : `${arch === 'x64' ? 'x86_64' : 'aarch64'}-apple-darwin`;

/** The program people download: it updates itself, one from `cargo run` not. */
export async function buildProgram(to, says = version) {
  const other = triple ? ['--target', triple] : [];
  cargo(['build', '--release', '--locked', ...other], {
    stdio: 'inherit',
    env: {
      ...process.env,
      JSMUSICDB_PLAYER_PACKAGED: '1',
      JSMUSICDB_PLAYER_VERSION: says,
    },
  });
  const name = `jsmusicdb-player${process.platform === 'win32' ? '.exe' : ''}`;
  await copyFile(path.join(target, triple ?? '', 'release', name), to);
  // a Mac with Apple silicon starts nothing without a signature; this one
  // names nobody
  if (process.platform === 'darwin')
    execFileSync('codesign', ['--force', '--sign', '-', to], {
      stdio: 'inherit',
    });
}

/** The licenses of all that is in the program, as those ask for. */
export async function libraryLicenses() {
  const host = /^host: (.*)$/m.exec(
    execFileSync('rustc', ['-vV'], { encoding: 'utf8' }),
  )[1];
  const all = metadata('--filter-platform', triple ?? host);
  const nodes = new Map(all.resolve.nodes.map(node => [node.id, node]));
  const used = new Set();
  const add = id => {
    if (used.has(id)) return;
    used.add(id);
    for (const { pkg, dep_kinds } of nodes.get(id).deps)
      if (dep_kinds.some(({ kind }) => kind === null)) add(pkg);
  };
  add(all.resolve.root);
  used.delete(all.resolve.root);
  const parts = [];
  for (const {
    id,
    name,
    version,
    license,
    repository,
    manifest_path,
  } of all.packages) {
    if (!used.has(id)) continue;
    const folder = path.dirname(manifest_path);
    const texts = [];
    for (const file of (await readdir(folder)).sort())
      if (/^(licen[cs]e|copying|copyright|notice)/i.test(file))
        texts.push(
          await readFile(path.join(folder, file), 'utf8').catch(() => ''),
        );
    parts.push(
      [`${name} ${version}`, license, repository, ...texts]
        .filter(Boolean)
        .join('\n\n'),
    );
  }
  return `The player has these libraries in it.\n\n${parts.join(`\n\n${'='.repeat(72)}\n\n`)}\n`;
}
