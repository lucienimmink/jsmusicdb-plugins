import { createHash } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { configPath } from './config.ts';

/**
 * One player for each settings file: two with the same name in the app would
 * both do what it asks. Returns what lets another one start.
 */
export async function lock(file = configPath()): Promise<() => Promise<void>> {
  // a socket and not a file with a process id: it is gone with the player
  const address =
    process.platform === 'win32'
      ? `\\\\.\\pipe\\jsmusicdb-player-${createHash('sha256').update(file).digest('hex').slice(0, 16)}`
      : path.join(path.dirname(file), `${path.basename(file)}.lock`);
  if (await answers(address))
    throw new Error('The player runs already on this computer.');
  if (process.platform !== 'win32') {
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await rm(address, { force: true });
  }
  const server = net.createServer(socket => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(address, resolve);
  });
  server.unref();
  return () => new Promise(resolve => server.close(() => resolve()));
}

const answers = (address: string) =>
  new Promise<boolean>(resolve => {
    const socket = net.connect(address);
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
