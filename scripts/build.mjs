/**
 * Zips plugins for uploading in JSMusicDB, Preferences › Plugins:
 *
 *   pnpm build               every plugin
 *   pnpm build starter       one plugin
 *
 * writes dist/{type}/{id}-{version}.zip, where the type is skins, visualizers
 * or other. plugin.json is at the root of the zip, and the files that are for
 * this repository only, such as screenshots.mjs, are left out.
 * A full build empties dist/ first; building named plugins only removes
 * the older zips of those plugins.
 * Run `pnpm validate` first; CI does.
 */
import { mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { zip } from 'zip-a-folder';
import {
  pluginFolders,
  pluginsDir,
  readManifest,
  repositoryFiles,
  root,
  zipPath,
} from './plugins.mjs';

const names = process.argv.slice(2);
const dist = path.join(root, 'dist');
if (!names.length) await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const folder of await pluginFolders(names)) {
  const { id } = await readManifest(folder);
  if (names.length) {
    for (const file of await readdir(dist, { recursive: true })) {
      const name = path.basename(file);
      const rest = name.slice(id.length + 1);
      if (name.startsWith(`${id}-`) && /^\d.*\.zip$/.test(rest)) {
        await rm(path.join(dist, file));
      }
    }
  }
  const target = await zipPath(folder);
  await mkdir(path.dirname(target), { recursive: true });
  await zip(path.join(pluginsDir, folder), target, {
    exclude: repositoryFiles,
  });
  console.log(`Wrote ${path.relative(root, target)}`);
}
