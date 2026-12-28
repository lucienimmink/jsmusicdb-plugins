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
import type { Band, Sound } from '../src/filters.ts';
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
  /** At the start, and from halfway each next one, a while apart. */
  sounds: Sound[] = [],
  /** In how many parts, of 25 ms each, the server gives a file. */
  parts = 40,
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
    const step = Math.ceil(file.length / parts);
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
      let [sound, ...changes] = sounds;
      let changeAt = 1500;
      const player = new Player({
        mpv,
        startMs: 15_000,
        shared,
        library: {
          track: async id => tracks.find(track => track.id === id),
          mediaUrl: async file => `http://127.0.0.1:${port}${file}`,
        },
        changed: ({ transport, trackId, positionMs = 0 }) => {
          if (changes.length && positionMs > changeAt) {
            changeAt = Infinity;
            [sound, ...changes] = changes;
            // one after the other, as the receiver does
            player
              .setSound(sound)
              .then(
                () => (changeAt = player.state().positionMs! + 1500),
                reject,
              );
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
          sound,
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
        sounds.map(replayGain => ({ replayGain })),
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

/** A tone of 32 bits for each channel, with these peaks. */
function tones(rate: number, seconds: number, hertz: number, peaks: number[]) {
  const channels = peaks.length;
  const file = Buffer.alloc(HEADER + rate * seconds * channels * 4);
  wav(rate, 0, 0).copy(file);
  file.writeUInt32LE(file.length - 8, 4);
  file.writeUInt16LE(channels, 22);
  file.writeUInt32LE(rate * channels * 4, 28);
  file.writeUInt16LE(channels * 4, 32);
  file.writeUInt16LE(32, 34);
  file.writeUInt32LE(file.length - HEADER, 40);
  for (let i = 0; i < rate * seconds; i++)
    for (const [c, peak] of peaks.entries())
      file.writeInt32LE(
        Math.round(peak * 2 ** 31 * Math.sin((2 * Math.PI * hertz * i) / rate)),
        HEADER + (i * channels + c) * 4,
      );
  return file;
}
/** The peak of a tone in one second of what was played, left or right. */
function peak(result: Buffer, rate: number, from: number, side: 0 | 1) {
  let most = 0;
  for (let i = from * rate; i < (from + 1) * rate; i++)
    most = Math.max(most, Math.abs(result.readIntLE(i * FRAME + side * 3, 3)));
  return most / 2 ** 23;
}
/** The largest bend in the wave, over that of the tone itself. */
function roughest(result: Buffer, rate: number, hertz: number, side: 0 | 1) {
  const at = (i: number) => result.readIntLE(i * FRAME + side * 3, 3) / 2 ** 23;
  const turn = 2 * Math.cos((2 * Math.PI * hertz) / rate);
  let most = 0;
  // not where it starts and stops
  for (let i = rate / 2; i < result.length / FRAME - rate / 2; i++)
    most = Math.max(most, Math.abs(at(i + 1) - turn * at(i) + at(i - 1)));
  return most;
}
const dB = (value: number) => 20 * Math.log10(value);

/** What a band does to a tone, in dB, by the Audio EQ Cookbook. */
function response(
  { type, frequency, q, gain = 0 }: Band,
  at: number,
  rate: number,
) {
  const w0 = (2 * Math.PI * frequency) / rate;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const A = 10 ** (gain / 40);
  const s = 2 * Math.sqrt(A) * alpha;
  const shelf = (c: number) => [
    [
      A * (A + 1 - (A - 1) * c + s),
      2 * A * (A - 1 - (A + 1) * c),
      A * (A + 1 - (A - 1) * c - s),
    ],
    [
      A + 1 + (A - 1) * c + s,
      -2 * (A - 1 + (A + 1) * c),
      A + 1 + (A - 1) * c - s,
    ],
  ];
  const poles = [1 + alpha, -2 * cos, 1 - alpha];
  const flip = (rows: number[][]) => rows.map(([x, y, z]) => [x!, -y!, z!]);
  const [b, a] = {
    peak: [
      [1 + alpha * A, -2 * cos, 1 - alpha * A],
      [1 + alpha / A, -2 * cos, 1 - alpha / A],
    ],
    'low-shelf': shelf(cos),
    'high-shelf': flip(shelf(-cos)),
    'low-pass': [[(1 - cos) / 2, 1 - cos, (1 - cos) / 2], poles],
    'high-pass': [[(1 + cos) / 2, -(1 + cos), (1 + cos) / 2], poles],
    'band-pass': [[alpha, 0, -alpha], poles],
    notch: [[1, -2 * cos, 1], poles],
    'all-pass': [[1 - alpha, -2 * cos, 1 + alpha], poles],
  }[type] as [number[], number[]];
  const w = (2 * Math.PI * at) / rate;
  const size = (row: number[]) =>
    Math.hypot(
      row.reduce((sum, value, i) => sum + value * Math.cos(i * w), 0),
      row.reduce((sum, value, i) => sum + value * Math.sin(i * w), 0),
    );
  return dB(size(b) / size(a));
}

test(
  'shared, every type of band sounds as in the app, with preamp and balance',
  options,
  async () => {
    const bands: Band[] = [
      { type: 'peak', frequency: 900, q: 1.4, gain: 6 },
      { type: 'low-shelf', frequency: 800, q: 0.7, gain: -5 },
      { type: 'high-shelf', frequency: 1300, q: 0.7, gain: 4 },
      { type: 'low-pass', frequency: 1500, q: 0.8 },
      { type: 'high-pass', frequency: 700, q: 0.8 },
      { type: 'band-pass', frequency: 1200, q: 1.1 },
      { type: 'notch', frequency: 600, q: 1.2 },
      { type: 'all-pass', frequency: 1000, q: 1 },
    ];
    const rate = 48_000;
    const file = tones(rate, 3, 1000, [0.25, 0.25]);
    const results = await Promise.all(
      [...bands.map(band => [band]), bands].map(async set => {
        const result = await played(
          { '/1.wav': file },
          [track('1', '/1.wav', { durationMs: 3000, sampleRate: rate })],
          true,
          [
            {
              replayGain: false,
              balance: -0.5,
              equalizer: { preamp: -6, bands: set },
            },
          ],
        );
        assert.equal(result.length, rate * 3 * FRAME);
        const wanted =
          dB(0.25) -
          6 +
          set.reduce((sum, band) => sum + response(band, 1000, rate), 0);
        return { set, result, wanted };
      }),
    );
    for (const { set, result, wanted } of results) {
      const name = set.map(({ type }) => type).join();
      const left = dB(peak(result, rate, 1, 0));
      const right = dB(peak(result, rate, 1, 1));
      assert.ok(
        Math.abs(left - wanted) < 0.02,
        `${name}: ${left}, not ${wanted}`,
      );
      assert.ok(
        Math.abs(left - right - 3.0103) < 0.02,
        `${name}: the right side`,
      );
    }
  },
);

test(
  'shared, the sound changes while it plays without a click or a sample lost',
  options,
  async () => {
    const rate = 48_000;
    const seconds = 12;
    const peakBand = (gain: number): Band => ({
      type: 'peak',
      frequency: 200,
      q: 1,
      gain,
    });
    const sound = (
      preamp: number,
      balance: number,
      ...bands: Band[]
    ): Sound => ({
      replayGain: false,
      ...(balance && { balance }),
      ...(bands.length && { equalizer: { preamp, bands } }),
    });
    const shelf: Band = { type: 'low-shelf', frequency: 100, q: 0.7, gain: 6 };
    const cases: Record<
      string,
      { sounds: Sound[]; left: number; right?: number }
    > = {
      'a band, and then the preamp': {
        sounds: [
          sound(-6, 0, peakBand(6)),
          sound(-6, 0, peakBand(-3)),
          sound(-9, 0, peakBand(-3)),
        ],
        left: -12,
      },
      'the balance': {
        sounds: [sound(0, 0), sound(0, 0.5), sound(0, -1)],
        left: 0,
        right: -Infinity,
      },
      'the equalizer on, with another band, and off': {
        sounds: [
          sound(0, 0),
          sound(-6, 0, peakBand(6)),
          sound(-6, 0, peakBand(6), shelf),
          sound(0, 0),
        ],
        left: 0,
      },
    };
    await Promise.all(
      Object.entries(cases).map(
        async ([name, { sounds, left, right = left }]) => {
          const result = await played(
            { '/1.wav': tones(rate, seconds, 200, [0.25, 0.25]) },
            [
              track('1', '/1.wav', {
                durationMs: seconds * 1000,
                sampleRate: rate,
              }),
            ],
            true,
            sounds,
            160,
          );
          assert.equal(
            result.length / FRAME,
            rate * seconds,
            `${name}: every sample`,
          );
          for (const [side, wanted] of [left, right].entries()) {
            const end = dB(
              peak(result, rate, seconds - 1, side as 0 | 1) / 0.25,
            );
            assert.ok(
              wanted === end ||
                Math.abs(end - wanted) < 0.05 ||
                (wanted === -Infinity && end < -100),
              `${name}: ends at ${end} dB, not ${wanted}`,
            );
            const rough = roughest(result, rate, 200, side as 0 | 1);
            assert.ok(rough < 0.003, `${name}: a jump of ${rough}`);
          }
        },
      ),
    );
  },
);

test(
  'shared, a mono track does not make those after it mono',
  options,
  async () => {
    const rate = 48_000;
    const result = await played(
      {
        '/1.wav': tones(rate, 3, 440, [0.5]),
        '/2.wav': tones(rate, 3, 440, [0.5, 0.125]),
      },
      ['/1.wav', '/2.wav'].map(file => track(file, file, { durationMs: 3000 })),
      true,
      [{ replayGain: false }],
    );
    assert.equal(result.length, 6 * rate * FRAME);
    assert.ok(Math.abs(peak(result, rate, 4, 0) - 0.5) < 0.001);
    assert.ok(Math.abs(peak(result, rate, 4, 1) - 0.125) < 0.001);
  },
);

test(
  'shared, a mono track with a balance is as loud on the near side, to its end',
  options,
  async () => {
    const rate = 48_000;
    const [plain, balanced] = await Promise.all(
      [0, -0.5].map(balance =>
        played(
          {
            '/1.wav': tones(rate, 3, 440, [0.5]),
            '/2.wav': tones(rate, 3, 440, [0.5, 0.5]),
          },
          // stereo first: what is written stays stereo
          ['/2.wav', '/1.wav'].map(file =>
            track(file, file, { durationMs: 3000 }),
          ),
          true,
          [{ replayGain: false, ...(balance && { balance }) }],
        ),
      ),
    );
    assert.equal(balanced!.length, 6 * rate * FRAME);
    const near = peak(plain!, rate, 4, 0);
    assert.ok(Math.abs(peak(balanced!, rate, 4, 0) - near) < 0.001);
    assert.ok(
      Math.abs(peak(balanced!, rate, 4, 1) - near * Math.SQRT1_2) < 0.001,
    );
  },
);

test('starts again with another device, and goes on', options, async () => {
  const mpv = new MpvProcess({ device: 'auto' }, ['--ao=null']);
  let stopped = 0;
  mpv.onexit = () => stopped++;
  const device = () => mpv.command(['get_property', 'audio-device']);
  try {
    await mpv.start();
    const closing = mpv.retarget({ device: 'null', shared: true });
    await mpv.start();
    await closing;
    assert.equal(await device(), 'null');
    assert.equal(stopped, 0, 'it did not stop by itself');
    void mpv.command(['quit']).catch(() => undefined);
    while (!stopped) await new Promise(resolve => setTimeout(resolve, 10));
  } finally {
    await mpv.close();
  }
});
