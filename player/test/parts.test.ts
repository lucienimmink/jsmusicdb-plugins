import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseCollection } from '../src/collection.ts';
import {
  type Account,
  type Config,
  configPath,
  readConfig,
  saveTokens,
  serverOrigin,
  withOutput,
  writeConfig,
} from '../src/config.ts';
import { ServerLibrary } from '../src/library.ts';
import { mpvArguments, parseDevices } from '../src/mpv.ts';
import { Server } from '../src/server.ts';
import { readEvents } from '../src/sse.ts';
import { track } from './fakes.ts';

test('reads events, also when they come in pieces', async () => {
  const text =
    ': hi\r\nid: 1\r\nevent: playback.command\r\ndata: {"a":\r\ndata: "é"}\r\n\r\ndata: x\n\n';
  const bytes = new TextEncoder().encode(text);
  for (const size of [1, 2, 7, bytes.length]) {
    const body = (async function* () {
      for (let i = 0; i < bytes.length; i += size)
        yield bytes.slice(i, i + size);
    })();
    assert.deepEqual(await Array.fromAsync(readEvents(body)), [
      { event: 'playback.command', data: '{"a":\n"é"}' },
      { event: 'message', data: 'x' },
    ]);
  }
});

test('reads the collection, with the tracks of a cue sheet', () => {
  const tracks = parseCollection({
    version: 2,
    albums: {
      x: {
        credit: 'Band',
        folder: 'Band/Album',
        albumgain: -7.4,
        tracks: [
          {
            id: '1',
            title: 'One',
            file: '01.flac',
            duration: 1000.4,
            trackgain: -6.1,
          },
          {
            id: '2',
            title: 'Two',
            file: 'all.flac',
            start: 0,
            end: 4.5,
            duration: 4500,
          },
        ],
      },
    },
  });
  assert.deepEqual(tracks.get('1'), {
    id: '1',
    title: 'One',
    artist: 'Band',
    path: '/Band/Album/01.flac',
    durationMs: 1000,
    album: 'x',
    trackGain: -6.1,
    albumGain: -7.4,
  });
  assert.equal(tracks.get('2')?.end, 4.5);
  assert.throws(() => parseCollection([]), /format 2/);
});

test('reads the collection again for a track that is new', async () => {
  let reads = 0;
  const library = new ServerLibrary({
    collection: async () =>
      new Map([
        ['a', track('a')],
        ...(++reads > 1 ? [['b', track('b')] as const] : []),
      ]),
    mediaUrl: async () => '',
  });
  assert.equal((await library.track('a'))?.id, 'a');
  assert.equal(reads, 1);
  assert.equal((await library.track('b'))?.id, 'b');
  assert.equal(await library.track('c'), undefined);
});

test('lists the devices themselves, on each system', () => {
  const text = [
    'List of detected audio devices:',
    "  'auto' (Autoselect device)",
    "  'pipewire/x' (Default)",
    "  'alsa/plughw:CARD=II,DEV=0' (DX5 II, USB Audio/Hardware device with all software conversions)",
    "  'alsa/dmix:CARD=II,DEV=0' (DX5 II, USB Audio/Direct sample mixing device)",
    "  'wasapi/{guid}' (Speakers (DX5 II))",
    "  'coreaudio/AppleUSB:1' (DX5 II)",
  ].join('\n');
  assert.deepEqual(parseDevices(text, 'linux'), [
    { device: 'alsa/hw:CARD=II,DEV=0', description: 'DX5 II, USB Audio' },
  ]);
  assert.deepEqual(parseDevices(text, 'win32'), [
    { device: 'wasapi/{guid}', description: 'Speakers (DX5 II)' },
  ]);
  assert.deepEqual(parseDevices(text, 'darwin'), [
    { device: 'coreaudio/AppleUSB:1', description: 'DX5 II' },
  ]);
  // shared: through the system's mixer
  const system = {
    device: 'auto',
    description: 'The default device of the system',
  };
  const pulse = "\n  'pulse/x' (DX5 II Headphones)";
  assert.deepEqual(parseDevices(text + pulse, 'linux', true), [
    system,
    { device: 'pipewire/x', description: 'Default' },
  ]);
  assert.deepEqual(parseDevices(pulse, 'linux', true), [
    system,
    { device: 'pulse/x', description: 'DX5 II Headphones' },
  ]);
  assert.deepEqual(parseDevices(text, 'win32', true), [
    system,
    { device: 'wasapi/{guid}', description: 'Speakers (DX5 II)' },
  ]);
});

test('has a device to itself, unless it is shared', () => {
  const own = mpvArguments({ device: 'x' }, 's');
  assert.ok(own.includes('--audio-exclusive=yes'));
  assert.ok(own.includes('--gapless-audio=weak'));
  const shared = mpvArguments({ device: 'x', shared: true }, 's');
  assert.ok(shared.includes('--audio-exclusive=no'));
  assert.ok(shared.includes('--gapless-audio=yes'));
});

test('the same device can be a player of its own when shared', () => {
  const own = withOutput([], 'DAC', 'x');
  assert.equal('shared' in own[0]!, false);
  assert.throws(() => withOutput(own, 'DAC', 'x', true), /already/);
  const both = withOutput(own, 'Shared', 'x', true);
  assert.equal(both.length, 2);
  assert.equal(both[1]!.shared, true);
  const renamed = withOutput(both, 'Desk', 'x', true);
  assert.deepEqual(renamed, [both[0], { ...both[1], name: 'Desk' }]);
});

test('keeps the tokens where only their owner can read them', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'player-test-'));
  try {
    const file = path.join(folder, 'sub', 'config.json');
    assert.equal(await readConfig(file), undefined);
    const config: Config = {
      server: 'http://x',
      jwt: 'j',
      refreshToken: 'r',
      outputs: [{ name: 'x', device: 'null', clientId: '12345678' }],
    };
    await writeConfig(config, file);
    assert.deepEqual(await readConfig(file), config);
    // a device added while the player runs stays
    await saveTokens(
      { server: 'http://x', jwt: 'j2', refreshToken: 'r2' },
      file,
    );
    assert.deepEqual(await readConfig(file), {
      ...config,
      jwt: 'j2',
      refreshToken: 'r2',
    });
    const { outputs, ...account } = config;
    await writeFile(file, JSON.stringify({ ...account, ...outputs[0] }));
    assert.deepEqual(await readConfig(file), config, 'the first version');
    if (process.platform !== 'win32')
      assert.equal((await stat(file)).mode & 0o777, 0o600);
  } finally {
    await rm(folder, { recursive: true });
  }
  assert.equal(
    configPath({ XDG_CONFIG_HOME: '/c' }, 'linux'),
    path.join('/c', 'jsmusicdb-player', 'config.json'),
  );
});

test('adds a device, or names it anew, and keeps names apart', () => {
  const one = withOutput([], 'Topping', 'alsa/a');
  const two = withOutput(one, 'Cyan 2', 'alsa/b');
  assert.deepEqual(
    two.map(({ name }) => name),
    ['Topping', 'Cyan 2'],
  );
  assert.notEqual(two[0]!.clientId, two[1]!.clientId);
  assert.deepEqual(withOutput(two, 'Holo', 'alsa/b')[1], {
    ...two[1],
    name: 'Holo',
  });
  assert.throws(() => withOutput(two, 'Topping', 'alsa/c'), /already/);
});

test("takes a server's address as people type it", () => {
  assert.equal(serverOrigin(' nas:16882 '), 'http://nas:16882');
  assert.equal(serverOrigin('https://music.example/'), 'https://music.example');
});

test('signs in anew once for calls at the same time, and keeps its own address for music', async () => {
  let refreshes = 0;
  const server = http.createServer((request, response) => {
    if (request.url === '/refresh-token') {
      refreshes++;
      response.end(JSON.stringify({ jwt: 'new', refreshToken: 'r2' }));
    } else if (request.headers.authorization !== 'Bearer new')
      response.writeHead(401).end();
    else
      response.end(
        JSON.stringify({ url: 'http://192.168.1.2:1/api/media/token' }),
      );
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const config: Account = {
      server: origin,
      jwt: 'old',
      refreshToken: 'r1',
    };
    const saved: string[] = [];
    const api = new Server(
      config,
      async ({ refreshToken }) => void saved.push(refreshToken),
    );
    const urls = await Promise.all([api.mediaUrl('/a'), api.mediaUrl('/b')]);
    assert.deepEqual(urls, [
      `${origin}/api/media/token`,
      `${origin}/api/media/token`,
    ]);
    assert.equal(refreshes, 1);
    assert.deepEqual(saved, ['r2']);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('says that the app may set the sound, on a shared device and to a server that knows it', async () => {
  let knows = false;
  const bodies: unknown[] = [];
  const server = http.createServer(async (request, response) => {
    if (request.method !== 'PUT') return response.end();
    let text = '';
    for await (const part of request) text += part;
    const body = JSON.parse(text) as { sound?: boolean };
    bodies.push(body.sound);
    response.writeHead(body.sound && !knows ? 400 : 204).end();
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const api = new Server(
      { server: `http://127.0.0.1:${port}`, jwt: 'j', refreshToken: 'r' },
      async () => {},
    );
    const output = { name: 'Desk', device: 'auto', clientId: 'c' };
    await api.output(output).register();
    assert.deepEqual(bodies.splice(0), [undefined], 'a device of its own');

    const shared = api.output({ ...output, shared: true });
    await shared.register();
    await shared.register();
    assert.deepEqual(bodies.splice(0), [true, undefined, undefined]);

    // the server was updated, which closed the connection
    knows = true;
    for await (const _ of shared.events(new AbortController().signal));
    await shared.register();
    assert.deepEqual(bodies.splice(0), [true]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
