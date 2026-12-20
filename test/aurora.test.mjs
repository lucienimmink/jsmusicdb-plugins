import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/aurora/index.js';
import { bandRanges } from '../plugins/aurora/bands.js';
import { curtainAt, follow, partLevels } from '../plugins/aurora/curtains.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

describe('the curtains', () => {
  it('each follow a part of the sound', () => {
    const frequencies = new Float32Array(1024).fill(-Infinity);
    // up to 160 Hz: two of the three octaves of the bass
    frequencies.fill(-20.5, 0, 7);
    const [bass, middle, treble] = partLevels(
      frequencies,
      bandRanges(1, 48000, 2048),
    );
    assert.ok(bass > 0.6);
    assert.equal(middle, 0);
    assert.equal(treble, 0);
  });
  it('stay in sight, at any level', () => {
    for (const level of [0, 0.5, 1]) {
      for (const i of [0, 1, 2]) {
        for (let x = 0; x <= 1; x += 0.01) {
          const levels = [level, level, level];
          const { bottom, height, brightness } = curtainAt(
            i,
            x,
            x * 50,
            levels,
          );
          assert.ok(bottom > 0.3 && bottom < 1, `${bottom}`);
          assert.ok(height > 0.15 && height < 0.8, `${height}`);
          assert.ok(brightness > 0 && brightness <= 1, `${brightness}`);
        }
      }
    }
  });
  it('fade slowly, to nothing', () => {
    assert.ok(follow(1, 0, 900) > 0.3);
    assert.equal(follow(1, 0, 9000), 0);
  });
});

it('drifts with the music, and stands still in silence', async () => {
  const sound = { frequencies: { mix: -40 } };
  const open = await openVisualizer(activate, 'aurora', { sound });
  const tops = now => named(open.drawn(now), 'drawImage').map(call => call[3]);
  const first = tops(1000);
  assert.equal(first.length, 3 * 240);
  assert.notDeepEqual(tops(1020), first);
  sound.frequencies = {};
  let now = 1040;
  while (open.frame(now) && now < 20_000) now += 40;
  assert.ok(now < 20_000);
  assert.deepEqual(tops(now + 40), tops(now + 80));
});
