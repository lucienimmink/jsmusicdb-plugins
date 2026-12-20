import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/beat-ripples/index.js';
import { bassPower, beatFinder } from '../plugins/beat-ripples/beats.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

describe('the beats', () => {
  it('are in the bass', () => {
    const at = hertz => {
      const frequencies = new Float32Array(1024).fill(-Infinity);
      frequencies[Math.round((hertz * 2048) / 48000)] = -10;
      return bassPower(frequencies, 48000);
    };
    near(at(70), 0.1);
    assert.equal(at(1000), 0);
  });
  it('are found once each, at 120 a minute', () => {
    const find = beatFinder();
    const found = [];
    for (let now = 0; now < 4000; now += 1000 / 60) {
      const power = 0.1 * Math.exp(-(now % 500) / 60);
      if (find(power, now)) found.push(now);
    }
    assert.equal(found.length, 8);
    found.forEach((at, i) => near(at, i * 500, 20));
  });
  it('are not in a steady bass, or in silence', () => {
    const count = power => {
      const find = beatFinder();
      let beats = 0;
      for (let now = 0; now < 4000; now += 20) if (find(power, now)) beats++;
      return beats;
    };
    // only where it starts
    assert.equal(count(0.1), 1);
    assert.equal(count(0), 0);
  });
});

it('sends a ring out from the sides of the art, until it is gone', async () => {
  const sound = { frequencies: { mix: -30 } };
  const { drawn, frame } = await openVisualizer(activate, 'beat-ripples', {
    sound,
    art: 100,
  });
  const radius = calls => named(calls, 'arc')[0][3];
  assert.equal(radius(drawn(1000)), 50);
  sound.frequencies = {};
  assert.ok(radius(drawn(1500)) > 100);
  assert.equal(frame(2000), true);
  assert.equal(frame(3500), false);
});
