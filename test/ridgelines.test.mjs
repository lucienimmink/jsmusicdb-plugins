import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/ridgelines/index.js';
import { ridge } from '../plugins/ridgelines/ridge.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

it('a ridge has its peaks, and is flat at the edge', () => {
  const heights = ridge(new Array(9).fill(0.5));
  assert.equal(heights[0], 0.25);
  assert.equal(heights[8], 0);
});

describe('the lines', () => {
  const open = player =>
    openVisualizer(activate, 'ridgelines', {
      sound: { frequencies: { left: -20.5 } },
      player,
      art: 100,
    });

  it('have the left channel on the left of the art', async () => {
    const { drawn } = await open({ state: 'playing' });
    const calls = drawn(1000);
    assert.equal(named(calls, 'stroke').length, 32);
    // the line in front is the last
    const [left, right] = named(calls, 'lineTo').slice(-3);
    const [, bottom] = named(calls, 'moveTo').at(-1).slice(1);
    assert.equal(left[1], 250);
    assert.ok(left[2] < bottom - 10);
    assert.deepEqual(right.slice(1), [350, bottom]);
  });

  it('move away while it plays, and stand still while paused', async () => {
    const player = { state: 'playing' };
    const { drawn, frame } = await open(player);
    const places = calls => named(calls, 'moveTo').map(([, , y]) => y);
    const first = places(drawn(1000));
    const second = places(drawn(1040));
    assert.ok(second[10] < first[10]);
    player.state = 'paused';
    assert.equal(frame(1060), false);
    assert.deepEqual(places(drawn(5000)), second);
  });
});
