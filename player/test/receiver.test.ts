import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Sound } from '../src/filters.ts';
import { Player } from '../src/player.ts';
import { Receiver } from '../src/receiver.ts';
import { SignedOutError } from '../src/server.ts';
import type { ServerEvent } from '../src/sse.ts';
import type { Command, Report } from '../src/types.ts';
import { FakeLibrary, FakeMpv, settle, track } from './fakes.ts';

const make = (
  events: (
    signal: AbortSignal,
  ) => AsyncIterable<ServerEvent> = async function* () {},
) => {
  const mpv = new FakeMpv();
  const reports: Report[] = [];
  const calls: string[] = [];
  const receiver = new Receiver({
    switchTo: async mode => void calls.push(mode),
    reconnectMs: 1,
    heartbeatMs: 3,
    server: {
      events,
      register: async () => void calls.push('register'),
      unregister: async () => void calls.push('unregister'),
      report: async report => void reports.push(report),
    },
  });
  receiver.attach(
    new Player({
      mpv,
      library: new FakeLibrary(track('a'), track('b')),
      changed: state => receiver.changed(state),
    }),
  );
  return { mpv, receiver, reports, calls };
};
const command = (
  type: Command['type'],
  more: Partial<Command> = {},
): Command => ({ requestId: type, type, ...more });

test('answers each command, and reports while it is played on', async () => {
  const { mpv, receiver, reports } = make();
  await receiver.handle(command('load', { trackId: 'a' }));
  assert.equal(reports.at(-1)?.requestId, 'load');
  assert.equal(reports.at(-1)?.state.transport, 'playing');
  const { length } = reports;
  mpv.at(1);
  mpv.at(2);
  assert.equal(reports.length, length, 'not for every moment');
  await receiver.handle(command('pause'));
  assert.equal(reports.at(-1)?.state.transport, 'paused');
  await receiver.handle(command('stop'));
  assert.deepEqual(reports.at(-1), {
    requestId: 'stop',
    state: { transport: 'stopped' },
  });
});

test('says what went wrong, and that nothing plays here after a restart', async () => {
  const { receiver, reports } = make();
  await receiver.handle(command('play'));
  assert.equal(reports.at(-1)?.error?.code, 'TAKEN_OVER');
  await receiver.handle(command('load', { trackId: 'x' }));
  assert.equal(reports.at(-1)?.error?.code, 'MEDIA_NOT_FOUND');
});

test('registers on every connection, stays registered, and leaves the list', async () => {
  const stop = new AbortController();
  let connections = 0;
  const { receiver, reports, calls } = make(async function* () {
    connections++;
    yield { event: 'open', data: '' };
    if (connections === 1) return;
    yield {
      event: 'playback.command',
      data: JSON.stringify({ data: command('load', { trackId: 'a' }) }),
    };
    await new Promise(resolve => setTimeout(resolve, 20));
    stop.abort();
  });
  await receiver.run(stop.signal);
  assert.equal(connections, 2);
  assert.ok(calls.filter(call => call === 'register').length > 3);
  assert.equal(calls.at(-1), 'unregister');
  assert.equal(reports.at(-1)?.requestId, 'load');
});

test('stops when the server signs it out', async () => {
  const { receiver } = make(async function* () {
    throw new SignedOutError();
  });
  await assert.rejects(
    receiver.run(new AbortController().signal),
    SignedOutError,
  );
  await settle();
});

test('passes the sound on, and one for music that is gone is no problem', async () => {
  const { receiver, reports } = make();
  const sound = { replayGain: false };
  await receiver.handle(command('sound', { sound }));
  assert.equal(reports.at(-1)?.error, undefined);
  await receiver.handle(command('load', { trackId: 'a', sound }));
  await receiver.handle(command('sound', { sound: { replayGain: true } }));
  assert.equal(reports.at(-1)?.requestId, 'sound');
  assert.equal(reports.at(-1)?.error, undefined);
});

test('reports how far the track has loaded, at once when that is all of it', async () => {
  const { mpv, receiver, reports } = make();
  await receiver.handle(command('load', { trackId: 'a' }));
  const { length } = reports;
  mpv.cachedTo(50);
  assert.equal(reports.length, length, 'not for every moment');
  mpv.cachedTo(199.9);
  assert.equal(reports.length, length + 1);
  assert.equal(reports.at(-1)?.state.bufferedMs, 200_000);
  mpv.at(1);
  assert.equal(reports.length, length + 1);
});

test('refuses a sound that is out of range, and changes nothing', async () => {
  const { receiver, reports } = make();
  await receiver.handle(command('load', { trackId: 'a' }));
  const band = { type: 'peak', frequency: 100, q: 1, gain: 3 };
  const equalizer = { preamp: 0, bands: [band] };
  for (const wrong of [
    { balance: 2 },
    { equalizer: { ...equalizer, preamp: 20 } },
    { equalizer: { preamp: 0, bands: [{ ...band, gain: 300 }] } },
    { equalizer: { preamp: 0, bands: [{ ...band, frequency: '1],x' }] } },
    { equalizer: { preamp: 0, bands: [{ ...band, type: 'volume' }] } },
  ]) {
    const sound = { replayGain: true, ...wrong } as Sound;
    await receiver.handle(command('sound', { sound }));
    assert.ok(reports.at(-1)?.error, JSON.stringify(wrong));
    assert.equal(reports.at(-1)?.state.transport, 'playing');
  }
  const sound = {
    replayGain: true,
    balance: 0.5,
    equalizer,
  } as Sound;
  await receiver.handle(command('sound', { sound }));
  assert.equal(reports.at(-1)?.error, undefined);
});

test('switches the device, also while nothing plays', async () => {
  const { receiver, reports, calls } = make();
  await receiver.handle(command('output', { mode: 'shared' }));
  assert.deepEqual(calls, ['shared']);
  assert.deepEqual(reports, [
    { requestId: 'output', state: { transport: 'stopped' } },
  ]);
});
