import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Track } from '../src/collection.ts';
import { MpvProcess } from '../src/mpv.ts';
import { Player } from '../src/player.ts';

// with mpv itself, which writes what a DAC would get to a file
let installed = true;
try {
  execFileSync('mpv', ['--no-config', '--version']);
} catch (error) {
  if (process.env.PLAYER_MPV === 'required') throw error;
  installed = false;
}

const HEADER = 44;
const FRAME = 6;

/** Stereo noise in 24 bits: any frame lost, doubled or changed shows. */
function wav(rate: number, frames: number, seed: number): Buffer {
  const file = Buffer.alloc(HEADER + frames * FRAME);
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(2, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * FRAME, 28);
  file.writeUInt16LE(FRAME, 32);
  file.writeUInt16LE(24, 34);
  file.write('data', 36);
  file.writeUInt32LE(frames * FRAME, 40);
  let value = seed;
  for (let at = HEADER; at < file.length; at++) {
    value = (Math.imul(value, 1103515245) + 12345) >>> 0;
    file[at] = value >>> 16;
  }
  return file;
}

/** What went to the device for these tracks, back in 24 bits. */
async function played(
  files: Record<string, Buffer>,
  tracks: Track[],
  shared = false,
  sounds?: [boolean, boolean],
): Promise<Buffer> {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'player-test-'));
  const output = path.join(folder, 'out.pcm');
  const server = http.createServer(async (request, response) => {
    const file = files[request.url!]!;
    const from = Number(/bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1]);
    const start = from || 0;
    response.writeHead(request.headers.range ? 206 : 200, {
      'Content-Type': 'audio/wav',
      'Accept-Ranges': 'bytes',
      'Content-Length': file.length - start,
      ...(request.headers.range && {
        'Content-Range': `bytes ${start}-${file.length - 1}/${file.length}`,
      }),
    });
    // slowly: mpv writes a file as fast as it gets the music
    const step = Math.ceil(file.length / 40);
    for (let at = start; at < file.length && !response.destroyed; at += step) {
      response.write(file.subarray(at, at + step));
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const mpv = new MpvProcess({ device: 'auto', shared }, [
    '--ao=pcm',
    '--ao-pcm-waveheader=no',
    '--audio-format=s32',
    `--ao-pcm-file=${output}`,
  ]);
  try {
    const order: (string | undefined)[] = [];
    await new Promise<void>((resolve, reject) => {
      let changed = false;
      const player = new Player({
        mpv,
        startMs: 15_000,
        shared,
        library: {
          track: async id => tracks.find(track => track.id === id),
          mediaUrl: async file => `http://127.0.0.1:${port}${file}`,
        },
        changed: ({ transport, trackId, positionMs = 0 }) => {
          if (sounds && !changed && positionMs > 1500) {
            changed = true;
            player.setSound({ replayGain: sounds[1] }).catch(reject);
          }
          if (trackId && order.at(-1) !== trackId) order.push(trackId);
          if (transport === 'stopped') resolve();
          if (transport === 'error') reject(new Error('It broke off.'));
        },
      });
      const [first, ...next] = tracks.map(({ id }) => id);
      player
        .load(first!, {
          next,
          ...(sounds && { sound: { replayGain: sounds[0] } }),
        })
        .catch(reject);
    });
    assert.deepEqual(
      order,
      tracks.map(({ id }) => id),
    );
    await mpv.close();
    const samples = await readFile(output);
    const result = Buffer.alloc((samples.length / 4) * 3);
    for (let from = 0, to = 0; from < samples.length; from += 4, to += 3)
      samples.copy(result, to, from + 1, from + 4);
    return result;
  } finally {
    await mpv.close();
    server.closeAllConnections();
    server.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

function assertSame(result: Buffer, expected: Buffer): void {
  assert.equal(result.length / FRAME, expected.length / FRAME, 'frames');
  assert.ok(result.equals(expected), 'every bit the same');
}

const options = { skip: !installed && 'mpv is not installed', timeout: 60_000 };
const track = (id: string, file: string, more: Partial<Track> = {}): Track => ({
  id,
  title: id,
  artist: 'Noise',
  path: file,
  ...more,
});

for (const rate of [44_100, 96_000])
  test(
    `files at ${rate} Hz follow without a gap, bit for bit`,
    options,
    async () => {
      const files = {
        '/1.wav': wav(rate, 4 * rate + 1, 1),
        '/2.wav': wav(rate, 4 * rate + 7, 2),
        '/3.wav': wav(rate, 4 * rate + 13, 3),
      };
      assertSame(
        await played(
          files,
          Object.keys(files).map(file =>
            track(file, file, { durationMs: 4000 }),
          ),
        ),
        Buffer.concat(Object.values(files).map(file => file.subarray(HEADER))),
      );
    },
  );

test('so do the tracks of one file with a cue sheet', options, async () => {
  const file = wav(44_100, 9 * 44_100, 4);
  assertSame(
    await played({ '/album.wav': file }, [
      track('1', '/album.wav', { start: 0, end: 3 + 1 / 75 }),
      track('2', '/album.wav', { start: 3 + 1 / 75, end: 6 + 2 / 75 }),
      track('3', '/album.wav', { start: 6 + 2 / 75 }),
    ]),
    file.subarray(HEADER),
  );
});

test(
  'shared, another sample rate does not open the device anew',
  options,
  async () => {
    // louder than they may be: left as they are
    const files = {
      '/1.wav': wav(48_000, 4 * 48_000, 5),
      '/2.wav': wav(96_000, 4 * 96_000, 6),
    };
    const result = await played(
      files,
      Object.keys(files).map(file =>
        track(file, file, { durationMs: 4000, trackGain: 1 }),
      ),
      true,
    );
    // the pcm output starts its file anew when it is opened again
    const first = files['/1.wav'].subarray(HEADER);
    assert.ok(
      result.subarray(0, first.length).equals(first),
      'the first track',
    );
    const frames = result.length / FRAME;
    assert.ok(Math.abs(frames - 8 * 48_000) < 100, `${frames} frames`);
  },
);

test(
  'shared, each track has its own ReplayGain, from its first sample',
  options,
  async () => {
    const rate = 48_000;
    const files = {
      '/1.wav': wav(rate, 4 * rate + 1, 7),
      '/2.wav': wav(rate, 4 * rate + 7, 8),
    };
    const gains = [-6, -12];
    const result = await played(
      files,
      Object.keys(files).map((file, i) =>
        track(file, file, {
          album: file,
          durationMs: 4000,
          trackGain: gains[i]!,
        }),
      ),
      true,
    );
    let at = 0;
    for (const [i, file] of Object.values(files).entries()) {
      const factor = 10 ** (gains[i]! / 20);
      let off = 0;
      for (let from = HEADER; from < file.length; from += 3, at += 3)
        off = Math.max(
          off,
          Math.abs(result.readIntLE(at, 3) - file.readIntLE(from, 3) * factor),
        );
      assert.ok(off < 4, `track ${i + 1} is ${off} off`);
    }
    assert.equal(at, result.length);
  },
);

for (const sounds of [
  [true, false],
  [false, true],
] as [boolean, boolean][])
  test(
    `shared, ReplayGain goes ${sounds[1] ? 'on' : 'off'} halfway without a sample lost`,
    options,
    async () => {
      const rate = 48_000;
      const files = {
        '/1.wav': wav(rate, 4 * rate + 1, 9),
        '/2.wav': wav(rate, 4 * rate + 7, 10),
      };
      const gains = [-6, -12];
      const result = await played(
        files,
        Object.keys(files).map((file, i) =>
          track(file, file, {
            album: file,
            durationMs: 4000,
            trackGain: gains[i]!,
          }),
        ),
        true,
        sounds,
      );
      const music = Object.values(files).map(file => file.subarray(HEADER));
      assert.equal(
        result.length,
        music.reduce((sum, { length }) => sum + length, 0),
        'every sample',
      );
      /** How far a second of a track is off with ReplayGain on or not. */
      const off = (i: number, second: number, on: boolean) => {
        const factor = on ? 10 ** (gains[i]! / 20) : 1;
        const before = i ? music[0]!.length : 0;
        let most = 0;
        const from = second * rate * FRAME;
        for (let at = from; at < from + rate * FRAME; at += 3)
          most = Math.max(
            most,
            Math.abs(
              result.readIntLE(before + at, 3) -
                music[i]!.readIntLE(at, 3) * factor,
            ),
          );
        return most;
      };
      assert.ok(off(0, 0, sounds[0]) < 4, 'the start as it was');
      assert.ok(off(0, 3, sounds[1]) < 4, 'the end of the track changed');
      assert.ok(off(1, 3, sounds[1]) < 4, 'and the next one, at its own gain');
    },
  );
