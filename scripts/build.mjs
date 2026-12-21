/**
 * Zips plugins for uploading in JSMusicDB, Preferences › Plugins:
 *
 *   pnpm build               every plugin
 *   pnpm build starter       one plugin
 *
 * writes dist/{id}-{version}.zip with plugin.json at the root of the zip,
 * without the files that are for this repository only, such as
 * screenshots.mjs.
 * Run `pnpm validate` first; CI does.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { zip } from 'zip-a-folder';
import {
  pluginFolders,
  pluginsDir,
  readManifest,
  repositoryFiles,
  root,
} from './plugins.mjs';

const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });

for (const folder of await pluginFolders(process.argv.slice(2))) {
  const { id, version } = await readManifest(folder);
  const target = path.join(dist, `${id}-${version}.zip`);
  await zip(path.join(pluginsDir, folder), target, {
    exclude: repositoryFiles,
  });
  console.log(`Wrote ${path.relative(root, target)}`);
}
