import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launchAgent, systemdUnit, windowsCommand } from '../src/autostart.ts';
import { lock } from '../src/lock.ts';
import { mpvMissing } from '../src/system.ts';

test('runs once for each settings file', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'player-test-'));
  try {
    const file = path.join(folder, 'config.json');
    const unlock = await lock(file);
    await assert.rejects(lock(file), /runs already/);
    const other = await lock(path.join(folder, 'other.json'));
    other();
    unlock();
    (await lock(file))();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('starts with the computer from a folder with any name', () => {
  const unit = systemdUnit(['/home/a b/100% "$x"/player'], { PATH: '/bin' });
  assert.ok(
    unit.includes('ExecStart="/home/a b/100%% \\"$$x\\"/player"\n'),
    unit,
  );
  assert.ok(unit.includes('Environment="PATH=/bin"\nRestart=on-failure\n'));
  const agent = launchAgent(['/Users/a&b/player'], { PATH: '/bin' }, '/log');
  assert.ok(agent.includes('<string>/Users/a&amp;b/player</string>'));
  assert.ok(agent.includes('<key>PATH</key>\n    <string>/bin</string>'));
  assert.equal(
    windowsCommand(['C:\\My music\\player.exe']),
    'cmd /c start "JSMusicDB player" /min "C:\\My music\\player.exe"',
  );
});

test('says how to get mpv on each system', () => {
  assert.match(mpvMissing('darwin'), /brew install mpv/);
  assert.match(mpvMissing('linux'), /apt install mpv/);
  assert.match(mpvMissing('win32'), /next to the program/);
});
