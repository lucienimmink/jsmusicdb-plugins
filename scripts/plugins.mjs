/**
 * Shared by the scripts: where plugins live and which files they may hold.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const pluginsDir = path.join(root, 'plugins');

/** The file types node-mp3stream accepts in a plugin zip. */
export const allowedExtensions = new Set([
  '.js',
  '.css',
  '.json',
  '.svg',
  '.png',
  '.webp',
  '.woff2',
  '.txt',
  '.md',
]);

/**
 * Files in a plugin's folder that are for this repository only: they stay
 * out of its zip. screenshots.mjs says what `pnpm screenshots` takes.
 */
export const repositoryFiles = ['screenshots.mjs'];

/** Folder names under plugins/, or only the ones asked for. */
export async function pluginFolders(names = []) {
  if (names.length) return names.map(name => path.basename(name));
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  return entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
}

export async function readManifest(folder) {
  const file = path.join(pluginsDir, folder, 'plugin.json');
  return JSON.parse(await readFile(file, 'utf8'));
}

/**
 * Every file in a plugin, as paths relative to its folder, leaving out the
 * repository's own.
 */
export async function pluginFiles(folder) {
  const dir = path.join(pluginsDir, folder);
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter(entry => entry.isFile())
    .filter(
      entry =>
        !(entry.parentPath === dir && repositoryFiles.includes(entry.name)),
    )
    .map(entry =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/'),
    )
    .sort();
}
