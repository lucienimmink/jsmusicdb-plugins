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
 * out of its zip. screenshots.mjs says what `pnpm screenshots` takes; what is
 * in icons/ is in skin.css, by `pnpm icons`, and what is in variants/ in a
 * stylesheet of its own, by `pnpm variants`.
 */
export const repositoryFiles = ['screenshots.mjs', 'icons/**', 'variants/**'];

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
        !(entry.parentPath === dir && repositoryFiles.includes(entry.name)) &&
        !['icons', 'variants'].includes(
          path.relative(dir, entry.parentPath).split(path.sep)[0],
        ),
    )
    .map(entry =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join('/'),
    )
    .sort();
}

/** Whether any of a plugin's scripts adds a skin: plugin.json does not say. */
export async function addsSkin(folder) {
  for (const file of await pluginFiles(folder)) {
    if (!file.endsWith('.js')) continue;
    const code = await readFile(path.join(pluginsDir, folder, file), 'utf8');
    if (/\bskins\b/.test(code)) return true;
  }
  return false;
}

/** What type of plugin it is, which is also its folder in dist/. */
export async function pluginType(folder) {
  const { contributes } = await readManifest(folder);
  if (contributes?.nowPlayingVisualizers?.length) return 'visualizers';
  return (await addsSkin(folder)) ? 'skins' : 'other';
}

/** Where `pnpm build` writes a plugin's zip. */
export async function zipPath(folder) {
  const { id, version } = await readManifest(folder);
  const type = await pluginType(folder);
  return path.join(root, 'dist', type, `${id}-${version}.zip`);
}
