/**
 * Writes player.json next to the downloads of a release: what a player that
 * updates itself reads (src/update.rs).
 *
 *   node player/scripts/manifest.mjs <folder with the downloads> <version>
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [folder, version] = process.argv.slice(2);
const files = {};
for (const name of (await readdir(folder)).sort())
  if (name.startsWith('jsmusicdb-player-'))
    files[name] = createHash('sha256')
      .update(await readFile(path.join(folder, name)))
      .digest('hex');
if (!version || !Object.keys(files).length)
  throw new Error('There is no version, or there are no downloads.');
await writeFile(
  path.join(folder, 'player.json'),
  `${JSON.stringify({ version, files }, null, 2)}\n`,
);
