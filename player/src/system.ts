import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { isSea } from 'node:sea';

/** Whether this is the program people download, with Node.js in it. */
export const isProgram = isSea();

/** What starts this player again: the program, or Node.js with its source. */
export const launcher = (): string[] =>
  isProgram
    ? [realpathSync(process.execPath)]
    : [process.execPath, realpathSync(process.argv[1]!)];

/** The mpv that came with the program, as on Windows, or the system's own. */
export function mpvPath(): string {
  const own = path.join(path.dirname(process.execPath), 'mpv', 'mpv.exe');
  return isProgram && process.platform === 'win32' && existsSync(own)
    ? own
    : 'mpv';
}

export function mpvMissing(platform: string = process.platform): string {
  const how: Record<string, string> = {
    win32: 'Keep the folder "mpv" next to the program, or install mpv.',
    darwin: 'Install it with Homebrew (https://brew.sh): brew install mpv',
    linux:
      "Install it with your system's packages, such as: sudo apt install mpv",
  };
  return `The player needs mpv, which is not found. ${how[platform] ?? how.linux}`;
}
