import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Output } from '../src/config.ts';
import { OutputSwitch } from '../src/output.ts';
import type { OutputState } from '../src/types.ts';
import { settle } from './fakes.ts';

const dac: Output = {
  name: 'DAC',
  device: 'hw',
  other: 'mix',
  clientId: '1',
};
const make = (
  switchTo: () => Promise<string | undefined>,
  output = dac,
  answerMs = 1000,
) => {
  const told: OutputState[] = [];
  const saved: Output[] = [];
  const device: OutputSwitch = new OutputSwitch({
    output,
    player: { switchTo },
    register: async () => void told.push(device.state),
    save: async each => void saved.push(each),
    answerMs,
  });
  return { device, told, saved };
};

test('shares the device, tells the app, and remembers it', async () => {
  const { device, told, saved } = make(async () => undefined);
  assert.deepEqual(device.state, { mode: 'exclusive', canSwitch: true });
  await device.to('exclusive');
  assert.deepEqual(told, []);
  await device.to('shared');
  assert.deepEqual(told, [{ mode: 'shared', canSwitch: true }]);
  assert.deepEqual(saved, [
    { ...dac, device: 'mix', other: 'hw', shared: true },
  ]);
  await device.to('exclusive');
  assert.deepEqual(saved[1], dac);
});

test('goes back, and says why, when the device does not open', async () => {
  let open!: (problem: string) => void;
  const { device, told, saved } = make(
    () => new Promise(resolve => (open = resolve)),
    dac,
    5,
  );
  // in time for the server, though it still tries
  await device.to('shared');
  assert.equal(device.state.mode, 'shared');
  open('In use.');
  await settle();
  assert.deepEqual(told.at(-1), {
    mode: 'exclusive',
    canSwitch: true,
    problem: 'In use.',
  });
  assert.deepEqual(saved, [dac]);
});

test('a device that can only be shared stays so', async () => {
  const { device } = make(async () => undefined, {
    name: 'PC',
    device: 'auto',
    shared: true,
    clientId: '2',
  });
  assert.deepEqual(device.state, { mode: 'shared' });
  await assert.rejects(device.to('exclusive'), /one way/);
});
