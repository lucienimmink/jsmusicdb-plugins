/**
 * Writes player.json next to the downloads of a release: what a player that
 * updates itself reads (src/update.rs). Those for macOS are released on their
 * own, and get player-macos.json.
 *
 *   node player/scripts/manifest.mjs <folder with the downloads> <version>
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [folder, version] = process.argv.slice(2);
const files = {};
let mac = false;
for (const name of (await readdir(folder)).sort())
  if (name.startsWith('jsmusicdb-player-')) {
    mac ||= name.includes('-macos-');
    files[name] = createHash('sha256')
      .update(await readFile(path.join(folder, name)))
      .digest('hex');
  }
if (!version || !Object.keys(files).length)
  throw new Error('There is no version, or there are no downloads.');
await writeFile(
  path.join(folder, mac ? 'player-macos.json' : 'player.json'),
  `${JSON.stringify({ version, files }, null, 2)}\n`,
);
