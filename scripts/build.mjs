/**
 * Zips plugins for uploading in JSMusicDB, Preferences › Plugins:
 *
 *   pnpm build               every plugin
 *   pnpm build starter       one plugin
 *
 * writes dist/{id}-{version}.zip with plugin.json at the root of the zip,
 * without the files that are for this repository only, such as
 * screenshots.mjs.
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
} from './plugins.mjs';

const names = process.argv.slice(2);
const dist = path.join(root, 'dist');
if (!names.length) await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const folder of await pluginFolders(names)) {
  const { id, version } = await readManifest(folder);
  if (names.length) {
    for (const file of await readdir(dist)) {
      const rest = file.slice(id.length + 1);
      if (file.startsWith(`${id}-`) && /^\d.*\.zip$/.test(rest)) {
        await rm(path.join(dist, file));
      }
    }
  }
  const target = path.join(dist, `${id}-${version}.zip`);
  await zip(path.join(pluginsDir, folder), target, {
    exclude: repositoryFiles,
  });
  console.log(`Wrote ${path.relative(root, target)}`);
}
