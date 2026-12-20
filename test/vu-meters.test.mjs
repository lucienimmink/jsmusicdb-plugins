import { dom } from './dom.mjs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activate } from '../plugins/vu-meters/index.js';
import {
  needlePosition,
  needleTarget,
  vuPosition,
} from '../plugins/vu-meters/levels.js';
import { fakeHost, fakeVisualizer } from './fake-host.mjs';

const amplitude = db => 10 ** (db / 20);
const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);

describe('the scale', () => {
  it('has +3 at the end, and 0 at about 70%', () => {
    assert.equal(vuPosition(3), 1);
    near(vuPosition(0), 0.708);
    near(vuPosition(-20), 0.071);
  });
  it('reads -10 dB as 0 VU, rests in silence and stops past the end', () => {
    const level = db => new Float32Array(64).fill(amplitude(db));
    near(needleTarget(level(-10)), vuPosition(0));
    near(needleTarget(level(-13)), vuPosition(-3));
    assert.equal(needleTarget(new Float32Array(64)), 0);
    assert.equal(needleTarget(level(0)), 1.04);
  });
  it('gets to 99% in 300 ms, however many frames that takes', () => {
    near(needlePosition(0, 1, 300), 0.99);
    near(needlePosition(1, 0, 300), 0.01);
    let position = 0;
    for (let i = 0; i < 30; i++) position = needlePosition(position, 1, 10);
    near(position, 0.99);
  });
});

describe('the meters', () => {
  for (const look of ['modern', 'classic']) {
    it(`${look}: a meter per channel, that comes to rest in silence`, async () => {
      const host = fakeHost(dom);
      activate(host);
      const sound = {
        samples: { left: amplitude(-13), right: amplitude(-10) },
      };
      const { visualizer, frame } = fakeVisualizer({ sound });
      const container = document.createElement('div');
      await host.calls.nowPlayingVisualizers[look](container, visualizer);

      const dials = container.shadowRoot.querySelectorAll(`.${look} svg`);
      assert.equal(dials.length, 2);
      const level = i =>
        Number(
          dials[i].querySelector('.reading').style.getPropertyValue('--level'),
        );
      assert.equal(frame(10_000), true);
      near(level(0), vuPosition(-3));
      near(level(1), vuPosition(0));

      sound.samples = {};
      assert.equal(frame(10_050), true);
      assert.ok(level(0) > 0);
      assert.equal(frame(20_000), false);
      assert.equal(level(0), 0);
    });
  }

  it('draws nothing when it was taken away while loading', async () => {
    const host = fakeHost(dom);
    activate(host);
    const { visualizer, abort } = fakeVisualizer();
    const container = document.createElement('div');
    const shown = host.calls.nowPlayingVisualizers.modern(
      container,
      visualizer,
    );
    abort();
    await shown;
    assert.equal(container.shadowRoot, null);
  });
});
