/**
 * The mpv that comes along with the player on Windows. The tests there use it
 * too:
 *
 *   node player/scripts/mpv.mjs <folder>
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';

// Windows' own tar knows zip; another can come first in the PATH
export const tar =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot, 'System32', 'tar.exe')
    : 'tar';

/** A server can be away for a moment: that is no reason to fail a build. */
async function fetchFile(url, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === attempts) throw error;
      console.warn(`${error.message}, once more`);
      await setTimeout(1000 * 2 ** attempt);
    }
  }
}

async function download(url, to, sha256) {
  const data = await fetchFile(url);
  const found = createHash('sha256').update(data).digest('hex');
  if (sha256 && found !== sha256)
    throw new Error(`${url} is not the file it was: ${found}`);
  await writeFile(to, data);
}

export async function windowsMpv(own) {
  const tag = 'v0.42.0';
  const mpv = 'https://github.com/mpv-player/mpv';
  const source = `https://raw.githubusercontent.com/mpv-player/mpv/${tag}`;
  await mkdir(own, { recursive: true });
  const zip = path.join(own, 'mpv.zip');
  // the other build needs the runtime of Visual C++, which not every Windows has
  await download(
    `${mpv}/releases/download/${tag}/mpv-${tag}-x86_64-w64-mingw32-full.zip`,
    zip,
    'c7d4ff6a67dd33659f71d81efa56335fea2213c7522fd67235f3abf0d9ea1dbd',
  );
  execFileSync(tar, ['-xf', zip, '-C', own, 'mpv.exe'], { stdio: 'inherit' });
  await rm(zip);
  await download(
    `${source}/LICENSE.GPL`,
    path.join(own, 'LICENSE.GPL.txt'),
    'edaef632cbb643e4e7a221717a6c441a4c1a7c918e6e4d56debc3d8739b233f6',
  );
  await download(
    `${source}/Copyright`,
    path.join(own, 'Copyright.txt'),
    'bfe9ee4cceabcb8ecbfadf208d04156f73d801e6a57369a5606bb8341e204a23',
  );
  await writeFile(
    path.join(own, 'README.txt'),
    `mpv ${tag}, as its makers built it: a program of its own, which the player starts.
It is free software under the GNU General Public License, version 2 or later.

The program: ${mpv}/releases/tag/${tag}
Its source, and how it is built: ${mpv}/tree/${tag}
`,
  );
}

if (import.meta.filename === path.resolve(process.argv[1]))
  await windowsMpv(path.resolve(process.argv[2]));
