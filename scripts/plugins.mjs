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
 * stylesheet of its own, by `pnpm variants`. A skin with styles has the same
 * in each folder of styles/.
 */
export const repositoryFiles = [
  'screenshots.mjs',
  'icons/**',
  'variants/**',
  'styles/*/icons/**',
  'styles/*/variants/**',
];

/** Folder names under plugins/, or only the ones asked for. */
export async function pluginFolders(names = []) {
  if (names.length) return names.map(name => path.basename(name));
  const entries = await readdir(pluginsDir, { withFileTypes: true });
  return entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
}

/**
 * The folders under plugins/ with a skin.css and what it is made of: that of
 * a plugin, and styles/{style}/ in one with styles.
 */
export async function skinFolders(names = []) {
  const folders = await pluginFolders(names);
  const all = await Promise.all(
    folders.map(async folder => {
      const styles = await readdir(path.join(pluginsDir, folder, 'styles'), {
        withFileTypes: true,
      }).catch(() => []);
      return [
        folder,
        ...styles
          .filter(entry => entry.isDirectory())
          .map(({ name }) => path.join(folder, 'styles', name))
          .sort(),
      ];
    }),
  );
  return all.flat();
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
          path
            .relative(dir, entry.parentPath)
            .replace(/^styles[\\/][^\\/]+[\\/]/, '')
            .split(path.sep)[0],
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

/**
 * What type of plugin it is, as the groups of Preferences › Plugins, which is
 * also its folder in dist/. The app has the same rules (plugins-preferences.ts).
 */
export async function pluginType(folder) {
  const {
    contributes = {},
    description,
    permissions = [],
  } = await readManifest(folder);
  if (contributes.nowPlayingVisualizers?.length) return 'visualizers';
  if (await addsSkin(folder)) return 'skins';
  const adds = (...points) => points.some(point => contributes[point]?.length);
  const may = (...names) => names.some(name => permissions.includes(name));
  // an example that shows everywhere has no place of its own
  const places = Object.keys(contributes).filter(
    point => point !== 'settings' && point !== 'settingsPages',
  );
  if (places.length > 3) return 'other';
  if (may('queue:provide') || adds('playlistSources', 'trackActions')) {
    return 'playlists';
  }
  if (
    may('accounts:read', 'scrobble:provide', 'scrobble:send') ||
    may('lastfm:scrobble', 'listenbrainz:submit') ||
    /\bscrobbl/i.test(description)
  ) {
    return 'listening';
  }
  if (
    may('equalizer:write') ||
    adds('nowPlayingActions', 'nowPlayingOverlays')
  ) {
    return 'now-playing';
  }
  if (
    may('art:provide', 'library:read') ||
    adds('artistActions', 'albumActions')
  ) {
    return 'collection';
  }
  return 'other';
}

/** Where `pnpm build` writes a plugin's zip. */
export async function zipPath(folder) {
  const { id, version } = await readManifest(folder);
  const type = await pluginType(folder);
  return path.join(root, 'dist', type, `${id}-${version}.zip`);
}
