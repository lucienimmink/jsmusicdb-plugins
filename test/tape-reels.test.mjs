import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/tape-reels/index.js';
import { EMPTY, FULL, reelsAt, touches } from '../plugins/tape-reels/tape.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

describe('the tape', () => {
  it('goes from one reel to the other', () => {
    const start = reelsAt(0, 200);
    near(start.supply.radius, FULL);
    near(start.takeUp.radius, EMPTY);
    const end = reelsAt(200, 200);
    near(end.supply.radius, EMPTY);
    near(end.takeUp.radius, FULL);
    // as much on one as is gone from the other
    const { supply, takeUp } = reelsAt(60, 200);
    near(supply.radius ** 2 + takeUp.radius ** 2, EMPTY ** 2 + FULL ** 2);
  });
  it('turns the emptier reel faster, at the same speed of the tape', () => {
    const [from, to] = [reelsAt(20, 200), reelsAt(20.01, 200)];
    const speed = reel =>
      (to[reel].turned - from[reel].turned) * from[reel].radius;
    assert.ok(to.takeUp.turned - from.takeUp.turned > 0);
    near(speed('takeUp') / speed('supply'), 1, 0.001);
  });
  it('stays on the reels without a duration, or past the end', () => {
    assert.deepEqual(reelsAt(5, 0).supply, { radius: FULL, turned: 0 });
    near(reelsAt(201, 200).takeUp.radius, FULL);
  });
  it('touches the reel on its left side', () => {
    const { x, y } = touches(-95, 98, 50);
    near(Math.hypot(x, y), 50);
    // at a right angle to the radius
    near(x * (-95 - x) + y * (98 - y), 0);
    assert.ok(x < -40);
  });
});

it('turns while it plays, and follows a seek while paused', async () => {
  const player = { state: 'playing', time: 0, track: { duration: 200 } };
  const { host, root, frame, abort } = await openVisualizer(
    activate,
    'tape-reels',
    { player },
  );
  const pack = side =>
    Number(root.querySelector(`.${side} .pack`).getAttribute('r'));
  assert.equal(frame(1000), true);
  assert.equal(pack('supply'), FULL);
  player.state = 'paused';
  assert.equal(frame(1020), false);
  player.time = 200;
  host.emitPlayer('seek', { position: 200 });
  assert.equal(pack('supply'), EMPTY);
  assert.equal(pack('take-up'), FULL);
  abort();
  player.time = 0;
  host.emitPlayer('seek', { position: 0 });
  assert.equal(pack('supply'), EMPTY);
});
