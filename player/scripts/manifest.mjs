/**
 * Writes player-linux.json, or that of another system, next to its downloads:
 * what a player that updates itself reads (src/update.rs). Without a system it
 * is player.json, which players up to 0.9 read on Linux and Windows.
 *
 *   node player/scripts/manifest.mjs <folder with the downloads> <version> [system]
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [folder, version, system] = process.argv.slice(2);
const files = {};
for (const name of (await readdir(folder)).sort())
  if (name.startsWith('jsmusicdb-player-'))
    files[name] = createHash('sha256')
      .update(await readFile(path.join(folder, name)))
      .digest('hex');
if (!version || !Object.keys(files).length)
  throw new Error('There is no version, or there are no downloads.');
await writeFile(
  path.join(folder, system ? `player-${system}.json` : 'player.json'),
  `${JSON.stringify({ version, files }, null, 2)}\n`,
);
