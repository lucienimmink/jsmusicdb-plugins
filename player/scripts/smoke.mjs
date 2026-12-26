/**
 * Tries the program that `pnpm build:player` made, on the system it is for:
 *
 *   node player/scripts/smoke.mjs
 *
 * It switches autostart on and off, so not on a computer that uses the player.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const dist = path.join(root, 'dist/player');
const windows = process.platform === 'win32';
const [name] = (await readdir(dist, { withFileTypes: true }))
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name);
const folder = path.join(dist, name);
const program = path.join(folder, `jsmusicdb-player${windows ? '.exe' : ''}`);
const { version } = JSON.parse(
  await readFile(path.join(root, 'player/package.json'), 'utf8'),
);
const temporary = await mkdtemp(path.join(os.tmpdir(), 'player-smoke-'));
const config = path.join(temporary, 'config.json');
const env = { ...process.env, JSMUSICDB_PLAYER_CONFIG: config };
const player = (...args) =>
  spawnSync(program, args, { env, encoding: 'utf8', timeout: 30_000 });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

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
    console.log(off.stdout.trim());
  }
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 5 });
}
