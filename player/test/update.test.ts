import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  autoUpdate,
  cleanUp,
  findUpdate,
  install,
  isNewer,
  packageName,
  parseRelease,
  replaceFiles,
} from '../src/update.ts';

const inFolder = async (work: (folder: string) => Promise<void>) => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'player-test-'));
  try {
    await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};
/** Writes the files, and the folders they are in. */
const write = async (folder: string, files: Record<string, string>) => {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, name)), { recursive: true });
    await writeFile(path.join(folder, name), text);
  }
};
const read = (...parts: string[]) => readFile(path.join(...parts), 'utf8');

test('knows which version is newer', () => {
  assert.equal(isNewer('0.10.0', '0.9.9'), true);
  assert.equal(isNewer('1.0.0', '0.99.0'), true);
  assert.equal(isNewer('0.3.0', '0.3.0'), false);
  assert.equal(isNewer('0.3.0', '0.3.1'), false);
  assert.throws(() => parseRelease({ version: '../1.0.0', files: {} }));
  assert.throws(() => parseRelease(null));
});

test('replaces the files, and leaves what is not its own', () =>
  inFolder(async folder => {
    const [from, to, old] = ['from', 'to', 'old'].map(name =>
      path.join(folder, name),
    ) as [string, string, string];
    await write(from, { player: 'new', 'mpv/mpv.exe': 'new', extra: 'new' });
    await write(to, { player: 'old', 'mpv/mpv.exe': 'old', mine: 'mine' });
    await replaceFiles(from, to, old, 'player');
    assert.equal(await read(to, 'player'), 'new');
    assert.equal(await read(to, 'mpv', 'mpv.exe'), 'new');
    assert.equal(await read(to, 'extra'), 'new');
    assert.equal(await read(to, 'mine'), 'mine');
  }));

test('puts every file back when one cannot be replaced', () =>
  inFolder(async folder => {
    const [from, to, old] = ['from', 'to', 'old'].map(name =>
      path.join(folder, name),
    ) as [string, string, string];
    await write(from, { a: 'new', added: 'new', player: 'new' });
    // a folder where the program should come
    await write(to, { a: 'old', 'player/x': 'old' });
    await write(old, { 'player/y': '' });
    await assert.rejects(replaceFiles(from, to, old, 'player'));
    assert.equal(await read(to, 'a'), 'old');
    assert.equal(await read(to, 'player', 'x'), 'old');
    assert.deepEqual((await readdir(to)).sort(), ['a', 'player']);
  }));

test('cleans up after an update, but not one that is busy', () =>
  inFolder(async folder => {
    await write(folder, {
      '.update-done/old/player': '',
      '.update-busy/download': '',
      player: '',
    });
    await cleanUp(folder);
    assert.deepEqual((await readdir(folder)).sort(), [
      '.update-busy',
      'player',
    ]);
  }));

test(
  'installs a newer version, unless it is damaged or not what it says',
  { skip: process.platform === 'win32' && 'a script is no program there' },
  () =>
    inFolder(async folder => {
      const name = packageName();
      const file = `${name}.tar.gz`;
      const make = async (says: string) => {
        await write(path.join(folder, name), {
          player: `#!/bin/sh\necho ${says}\n`,
        });
        await chmod(path.join(folder, name, 'player'), 0o755);
        execFileSync('tar', ['-czf', file, name], { cwd: folder });
        return readFile(path.join(folder, file));
      };
      let data = await make('1.2.0');
      let sha256 = createHash('sha256').update(data).digest('hex');
      const server = http.createServer((request, response) => {
        if (request.url === '/player/player.json')
          response.end(
            JSON.stringify({ version: '1.2.0', files: { [file]: sha256 } }),
          );
        else if (request.url === `/player@1.2.0/${file}`) response.end(data);
        else response.writeHead(404).end();
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const releases = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const here = path.join(folder, 'here');
      await write(here, { player: 'old' });
      try {
        assert.equal(await findUpdate('1.2.0', undefined, releases), undefined);
        const release = (await findUpdate('1.1.0', undefined, releases))!;
        const go = () => install(release, here, 'player', undefined, releases);

        data = Buffer.concat([data, Buffer.from('x')]);
        await assert.rejects(go(), /damaged/);
        data = await make('1.0.0');
        sha256 = createHash('sha256').update(data).digest('hex');
        release.files[file] = sha256;
        await assert.rejects(go(), /is version 1\.0\.0/);
        assert.equal(await read(here, 'player'), 'old');

        data = await make('1.2.0');
        release.files[file] = createHash('sha256').update(data).digest('hex');
        await go();
        assert.match(await read(here, 'player'), /1\.2\.0/);
        assert.deepEqual(await readdir(here), ['player']);
      } finally {
        server.closeAllConnections();
        server.close();
      }
    }),
);

test('starts the new version only when nothing has played for a while', async () => {
  const messages: string[] = [];
  let tries = 0;
  let busy = true;
  let looks = 0;
  const ready = await autoUpdate(new AbortController().signal, {
    update: async () => {
      if (++tries < 3) throw new Error('No network.');
      return '9.0.0';
    },
    busy: () => {
      if (++looks === 5) busy = false;
      return busy;
    },
    log: message => messages.push(message),
    everyMs: 1,
    idleMs: 3,
    lookMs: 1,
  });
  assert.equal(ready, true);
  // three looks after the last one at which something played
  assert.equal(looks, 7);
  // the same error once
  assert.equal(messages.length, 2);
  assert.match(messages[1]!, /Version 9\.0\.0/);
});

test('stops looking when the player stops', async () => {
  const stop = new AbortController();
  const waiting = autoUpdate(stop.signal, {
    update: async () => undefined,
    busy: () => false,
    log: () => {},
  });
  stop.abort();
  assert.equal(await waiting, false);
});
