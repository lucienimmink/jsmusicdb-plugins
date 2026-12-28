import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import {
  access,
  link,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Another address is for the tests. */
const RELEASES =
  process.env.JSMUSICDB_PLAYER_RELEASES ??
  'https://github.com/lucienimmink/jsmusicdb-plugins/releases/download';
const ANSWER_MS = 30_000;
const DOWNLOAD_MS = 30 * 60_000;
const TRY_MS = 30_000;
/** What an update leaves next to the program while it is busy. */
const WORK = '.update-';
const DAY_MS = 24 * 60 * 60_000;

/** `player.json` of the newest release. */
export interface Release {
  version: string;
  /** The SHA-256 of each download, by its name. */
  files: Record<string, string>;
}

const windows = process.platform === 'win32';
const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = {
  win32: 'windows',
  darwin: 'macos',
};

/** The folder in the download for this system, as scripts/build.mjs names it. */
export const packageName = (
  platform = process.platform,
  arch: string = process.arch,
): string => `jsmusicdb-player-${SYSTEMS[platform] ?? platform}-${arch}`;

export function parseRelease(data: unknown): Release {
  const { version, files } = (data ?? {}) as Partial<Release>;
  if (
    typeof version !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(version) ||
    typeof files !== 'object' ||
    files === null
  )
    throw new Error('The newest version could not be read.');
  return { version, files };
}

/** Whether version `a` comes after `b`. */
export function isNewer(a: string, b: string): boolean {
  const [left, right] = [a, b].map(version => version.split('.').map(Number));
  for (const [i, part] of left!.entries())
    if (part !== right![i]) return part > (right![i] ?? 0);
  return false;
}

async function get(url: string, ms: number, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(ms);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`${url} answers ${response.status}.`);
  }
  return response;
}

/** The newest version, when it is newer than this one and there for this system. */
export async function findUpdate(
  current: string,
  signal?: AbortSignal,
  releases = RELEASES,
): Promise<Release | undefined> {
  const response = await get(
    `${releases}/player/player.json`,
    ANSWER_MS,
    signal,
  );
  const release = parseRelease(await response.json());
  return isNewer(release.version, current) &&
    Object.hasOwn(release.files, packed())
    ? release
    : undefined;
}

const packed = () => `${packageName()}.${windows ? 'zip' : 'tar.gz'}`;

/**
 * Puts the files of a release in the place of those in `folder`. The program
 * that runs now goes on as it is, until it starts again.
 */
export async function install(
  { version, files }: Release,
  folder: string,
  program: string,
  signal?: AbortSignal,
  releases = RELEASES,
): Promise<void> {
  // next to the program: only within one disk a file moves in one go
  const work = await mkdtemp(path.join(folder, WORK));
  try {
    const name = packed();
    const file = path.join(work, name);
    // from the release of that version, whose files never change
    const response = await get(
      `${releases}/player@${version}/${name}`,
      DOWNLOAD_MS,
      signal,
    );
    const hash = createHash('sha256');
    await pipeline(
      response.body!,
      new Transform({
        transform(chunk, _encoding, done) {
          hash.update(chunk);
          done(null, chunk);
        },
      }),
      createWriteStream(file),
    );
    if (hash.digest('hex') !== files[name])
      throw new Error('The download is damaged.');
    // Windows' own tar knows zip; another can come first in the PATH
    const tar = windows
      ? path.join(
          process.env.SystemRoot ?? 'C:\\Windows',
          'System32',
          'tar.exe',
        )
      : 'tar';
    await run(tar, ['-xf', file, '-C', work], { windowsHide: true });
    const fresh = path.join(work, packageName());
    const { stdout } = await run(path.join(fresh, program), ['--version'], {
      timeout: TRY_MS,
      windowsHide: true,
    });
    if (stdout.trim() !== version)
      throw new Error(`The download is version ${stdout.trim()}.`);
    signal?.throwIfAborted();
    await replaceFiles(fresh, folder, path.join(work, 'old'), program);
  } finally {
    // Windows keeps the program that runs: that one goes with the next start
    await removeOnce(work);
  }
}

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );
/** False when something in it is still in use. */
const removeOnce = (folder: string) =>
  rm(folder, { recursive: true, force: true }).then(
    () => true,
    () => false,
  );
/**
 * The old program may need a moment to stop. Not with `maxRetries`: Node.js
 * tries again for each folder in the folder, which takes minutes.
 */
async function remove(folder: string): Promise<void> {
  for (let tries = 1; !(await removeOnce(folder)) && tries < 6; tries++)
    await new Promise(resolve => setTimeout(resolve, tries * 200));
}

/**
 * Moves every file in `from` to the same place in `to`, and what was there to
 * `old`. All of them, or none: when one fails, the old ones come back.
 */
export async function replaceFiles(
  from: string,
  to: string,
  old: string,
  last?: string,
): Promise<void> {
  const files = (await readdir(from, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => path.relative(from, path.join(entry.parentPath, entry.name)))
    // the program itself last: until then the old one starts
    .sort((a, b) => Number(a === last) - Number(b === last));
  const undo: (() => Promise<void>)[] = [];
  try {
    for (const file of files) {
      const target = path.join(to, file);
      const backup = path.join(old, file);
      await mkdir(path.dirname(target), { recursive: true });
      await mkdir(path.dirname(backup), { recursive: true });
      if (await exists(target)) {
        // Windows lets a program that runs move, but not be replaced. Elsewhere
        // the file is never gone, not for a moment.
        if (windows) await rename(target, backup);
        else await link(target, backup).catch(() => rename(target, backup));
        undo.push(() => rename(backup, target));
      } else undo.push(() => rm(target, { force: true }));
      await rename(path.join(from, file), target);
    }
  } catch (error) {
    for (const back of undo.reverse()) await back().catch(() => undefined);
    throw error;
  }
}

/** Removes what earlier updates left: the old program, or half a download. */
export async function cleanUp(folder: string): Promise<void> {
  const names = await readdir(folder).catch(() => []);
  for (const name of names.filter(each => each.startsWith(WORK))) {
    const work = path.join(folder, name);
    // another player in this folder may be busy with one
    const { mtimeMs } = await stat(work).catch(() => ({ mtimeMs: Date.now() }));
    if ((await exists(path.join(work, 'old'))) || Date.now() - mtimeMs > DAY_MS)
      await remove(work);
  }
}

export interface AutoUpdateOptions {
  /** Installs what is newer, and says which version that is. */
  update: () => Promise<string | undefined>;
  /** Whether something plays, or is paused. */
  busy: () => boolean;
  log: (message: string) => void;
  everyMs?: number;
  idleMs?: number;
  lookMs?: number;
}

/**
 * Keeps the program up to date. Resolves once a new version is in place and
 * nothing has played for a while: then it can start again. Or with false,
 * when `signal` aborts.
 */
export async function autoUpdate(
  signal: AbortSignal,
  {
    update,
    busy,
    log,
    everyMs = 6 * 60 * 60_000,
    idleMs = 30_000,
    lookMs = 1000,
  }: AutoUpdateOptions,
): Promise<boolean> {
  const wait = (ms: number) =>
    new Promise<void>(resolve => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done);
      if (signal.aborted) done();
    });
  let failed = '';
  while (!signal.aborted) {
    try {
      const version = await update();
      if (version) {
        log(`Version ${version} is here: it starts once nothing plays.`);
        break;
      }
      failed = '';
    } catch (error) {
      const { message } = error as Error;
      // without a network it would say so all day
      if (!signal.aborted && message !== failed)
        log(`Unable to update: ${message} It tries again later.`);
      failed = message;
    }
    await wait(everyMs);
  }
  for (let idle = 0; !signal.aborted; idle += lookMs) {
    if (busy()) idle = 0;
    if (idle >= idleMs) return true;
    await wait(lookMs);
  }
  return false;
}
