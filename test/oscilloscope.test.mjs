import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/oscilloscope/index.js';
import { triggerAt } from '../plugins/oscilloscope/trigger.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

describe('the trigger', () => {
  const wave = (length, at) => Float32Array.from({ length }, (_, i) => at(i));

  it('starts a tone at the same place, wherever its samples start', () => {
    for (const shift of [0, 13, 50, 77]) {
      const samples = wave(400, i =>
        Math.sin(((i + shift) / 100) * 2 * Math.PI),
      );
      const start = triggerAt(samples, 200);
      near(samples[start], 0, 0.07);
      assert.ok(samples[start + 25] > 0.99);
    }
  });
  it('takes the biggest hill', () => {
    const hills = [-1, 1, 1, -1, 3, 3, -1, 2, -1, -1];
    assert.equal(triggerAt(Float32Array.from(hills), 9), 4);
  });
  it('is at the start without one', () => {
    assert.equal(triggerAt(new Float32Array(64), 32), 0);
    assert.equal(triggerAt(new Float32Array(64).fill(1), 32), 0);
  });
});

it('draws a line that glows on, and then rests flat in the middle', async () => {
  const sound = { samples: { mix: 0.5 } };
  const open = await openVisualizer(activate, 'oscilloscope', { sound });
  const first = open.drawn(1000);
  near(named(first, 'moveTo')[0][2], 60 * (1 - 0.45));
  assert.equal(named(first, 'beginPath').length, 1);
  assert.equal(named(open.drawn(1020), 'beginPath').length, 2);
  sound.samples = {};
  assert.equal(open.frame(1040), true);
  assert.equal(open.frame(2000), false);
  assert.equal(named(open.drawn(2020), 'moveTo').at(-1)[2], 60);
});
