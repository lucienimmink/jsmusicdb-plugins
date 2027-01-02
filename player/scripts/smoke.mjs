/**
 * Tries the program that `pnpm build:player` made, on the system it is for:
 *
 *   node player/scripts/smoke.mjs
 *
 * It switches autostart on and off, so not on a computer that uses the player.
 * There, on Linux, `smoke.mjs update` tries only whether it updates itself.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { buildProgram, version } from './cargo.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const dist = path.join(root, 'dist/player');
const windows = process.platform === 'win32';
const mac = process.platform === 'darwin';
const system = windows ? 'windows' : mac ? 'macos' : 'linux';
const name = `jsmusicdb-player-${system}-${process.arch}`;
const newest = `player-${system}.json`;
const folder = path.join(dist, name);
const program = path.join(folder, `jsmusicdb-player${windows ? '.exe' : ''}`);
const temporary = await mkdtemp(path.join(os.tmpdir(), 'player-smoke-'));
const config = path.join(temporary, 'config.json');
const env = { ...process.env, JSMUSICDB_PLAYER_CONFIG: config };
const player = (...args) =>
  spawnSync(program, args, { env, encoding: 'utf8', timeout: 30_000 });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function tryAutostart() {
  const on = player('autostart');
  assert.equal(on.status, 0, on.stderr);
  console.log(on.stdout.trim());
  try {
    // on Windows it does not get this settings file: only what is registered
    if (windows) {
      const registered = execFileSync(
        'reg',
        [
          'query',
          'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
          '/v',
          'JSMusicDB player',
        ],
        { encoding: 'utf8' },
      );
      assert.ok(registered.includes(program), registered);
    }
    let second;
    for (let i = 0; i < 20; i++) {
      await wait(500);
      second = spawnSync(program, [], { env, encoding: 'utf8', timeout: 2000 });
      if (/runs already/.test(second.stderr)) break;
    }
    assert.match(second.stderr, /runs already/, second.stdout);
    console.log('It runs, and only once.');
  } finally {
    const off = player('autostart', 'off');
    if (windows) spawnSync('taskkill', ['/f', '/im', 'jsmusicdb-player.exe']);
    assert.equal(off.status, 0, off.stderr);
    assert.match(off.stdout, /The player stopped/);
    console.log(off.stdout.trim());
  }
}

/** The player updates itself: from a copy, to a build that says it is newer. */
async function tryUpdate() {
  const next = '99.0.0';
  const releases = path.join(temporary, 'releases');
  const fresh = path.join(releases, name);
  const installed = path.join(temporary, 'installed');
  await cp(folder, installed, { recursive: true });
  await cp(folder, fresh, { recursive: true });
  await buildProgram(path.join(fresh, path.basename(program)), next);
  const downloads = path.join(temporary, 'downloads');
  await mkdir(downloads);
  const file = `${name}.${windows ? 'zip' : 'tar.gz'}`;
  execFileSync(
    windows ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar',
    [windows ? '-acf' : '-czf', path.join(downloads, file), name],
    { cwd: releases },
  );
  execFileSync(process.execPath, [
    path.join(import.meta.dirname, 'manifest.mjs'),
    downloads,
    next,
    system,
  ]);
  const server = http.createServer(async (request, response) => {
    const at = decodeURIComponent(request.url);
    const found =
      at === `/player/${newest}`
        ? newest
        : at === `/player@${next}/${file}` && file;
    if (!found) return response.writeHead(404).end();
    response.end(await readFile(path.join(downloads, found)));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const own = path.join(installed, path.basename(program));
  const updating = {
    ...env,
    JSMUSICDB_PLAYER_RELEASES: `http://127.0.0.1:${server.address().port}`,
  };
  const installedVersion = () =>
    spawnSync(own, ['--version'], { encoding: 'utf8' }).stdout?.trim();
  let running;
  let output = '';
  if (windows) {
    // as with the computer: with a console of its own, which it closes. It
    // starts other programs without one, and nobody sees what it says
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Start-Process -WindowStyle Minimized -FilePath '${own}'`,
      ],
      { env: updating, stdio: 'inherit' },
    );
  } else {
    running = spawn(own, [], { env: updating });
    running.stdout.on('data', data => (output += data));
    running.stderr.on('data', data => (output += data));
  }
  try {
    // it waits half a minute without music before it starts again
    if (windows) {
      for (let i = 0; i < 90 && installedVersion() !== next; i++)
        await wait(1000);
    } else {
      for (let i = 0; i < 180 && !/Starting the new/.test(output); i++)
        await wait(500);
      assert.match(output, /Version 99\.0\.0 is here/, output);
      assert.match(output, /Starting the new version/, output);
    }
    assert.equal(installedVersion(), next);
    let second;
    for (let i = 0; i < 20; i++) {
      await wait(500);
      second = spawnSync(own, [], {
        env: updating,
        encoding: 'utf8',
        timeout: 2000,
      });
      if (/runs already/.test(second.stderr)) break;
    }
    assert.match(second.stderr, /runs already/, output + second.stdout);
    assert.ok((await readdir(installed)).includes('README.txt'));
    // the new version removes it, which on Windows is the sign that it started
    for (let i = 0; i < (windows ? 120 : 20); i++) {
      if (!(await readdir(installed)).some(each => each.startsWith('.update-')))
        break;
      await wait(500);
    }
    const left = (await readdir(installed)).filter(each =>
      each.startsWith('.update-'),
    );
    assert.deepEqual(left, [], 'nothing of the update is left');
    console.log('It updates itself, and goes on as the new version.');
  } finally {
    if (windows) spawnSync('taskkill', ['/f', '/im', 'jsmusicdb-player.exe']);
    else running.kill('SIGKILL');
    server.closeAllConnections();
    server.close();
    await wait(500);
  }
}

try {
  assert.equal(player('--version').stdout.trim(), version);
  console.log(`Starts: ${name} ${version}`);

  const unset = player();
  assert.equal(unset.status, 1);
  assert.match(unset.stderr, /Not set up yet/);

  if (windows) {
    const mpv = path.join(folder, 'mpv', 'mpv.exe');
    const protocols = execFileSync(mpv, ['--no-config', '--list-protocols'], {
      encoding: 'utf8',
    });
    assert.match(protocols, /https:/);
    const devices = player('devices');
    assert.equal(devices.status, 0, devices.stderr);
    console.log(`Has its own mpv. Devices:\n${devices.stdout || '  none'}`);
  }

  // a server that is not there: it keeps trying, which shows that it runs
  await writeFile(
    config,
    JSON.stringify({
      server: 'http://127.0.0.1:9',
      jwt: 'x',
      refreshToken: 'x',
      outputs: [{ name: 'Smoke', device: 'null', clientId: 'smoketest1' }],
    }),
  );
  if (process.argv[2] !== 'update') await tryAutostart();
  await tryUpdate();
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
}
