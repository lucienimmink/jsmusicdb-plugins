import { dom } from './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { bandLevel, bandRanges } from '../plugins/spectrum-analyser/bands.js';
import { activate } from '../plugins/spectrum-analyser/index.js';
import { peakHeight } from '../plugins/spectrum-analyser/peak.js';
import { fakeHost, fakeVisualizer } from './fake-host.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);

afterEach(() => mock.restoreAll());

describe('bands', () => {
  const dB = (...values) => new Float32Array(values);

  it('divide ten octaves from 20 Hz without holes', () => {
    const bands = bandRanges(4, 48000, 8192);
    assert.equal(bands.length, 40);
    near((bands[0].from * 48000) / 8192, 20);
    near((bands[39].to * 48000) / 8192, 20480);
    bands.slice(1).forEach(({ from }, i) => assert.equal(from, bands[i].to));
  });
  it('have a level from 0 to 1, of their loudest frequency', () => {
    const band = { from: 1, to: 3 };
    assert.equal(bandLevel(dB(0, -100, -100, -100, 0), band), 0);
    near(bandLevel(dB(0, -85, -52.75, -85, 0), band), 0.5);
    assert.equal(bandLevel(dB(-85, 0, 0, 0, -85), band), 1);
  });
  it('interpolate when narrower than two frequencies are apart', () => {
    near(bandLevel(dB(-85, -20.5), { from: 0.25, to: 0.5 }), 0.5);
  });
  it('are 0 in silence and above the sample rate', () => {
    const silence = dB(-Infinity, -Infinity, -Infinity);
    assert.equal(bandLevel(silence, { from: 0.5, to: 1.5 }), 0);
    assert.equal(bandLevel(dB(0, 0), { from: 7.5, to: 9 }), 0);
    const loud = dB(-Infinity, -20.5, -Infinity);
    assert.equal(bandLevel(loud, { from: 0.5, to: 1.5 }), 1);
  });
});

it('a peak hangs for a moment, and then falls to the bottom', () => {
  const peak = { level: 0.8, since: 1000 };
  assert.equal(peakHeight(peak, 1500), 0.8);
  assert.ok(peakHeight(peak, 1700) < 0.8);
  assert.ok(peakHeight(peak, 1900) < peakHeight(peak, 1700));
  assert.equal(peakHeight(peak, 9000), 0);
});

describe('the canvas', () => {
  const open = async (look, sound) => {
    const rects = [];
    const context = {
      clearRect: () => void rects.splice(0),
      fillRect: (...rect) => void rects.push(rect),
      createLinearGradient: () => ({ addColorStop() {} }),
    };
    const { prototype } = window.HTMLCanvasElement;
    mock.method(prototype, 'getContext', () => context);
    mock.getter(prototype, 'clientWidth', () => 600);
    mock.getter(prototype, 'clientHeight', () => 120);
    const host = fakeHost(dom);
    activate(host);
    const { visualizer, frame } = fakeVisualizer({ sound });
    const container = document.createElement('div');
    document.body.append(container);
    await host.calls.nowPlayingVisualizers[look](container, visualizer);
    return { rects, frame };
  };

  it('has a bar and a peak for every band, until it is quiet', async () => {
    const sound = { frequencies: { mix: -52.75 } };
    const { rects, frame } = await open('bars', sound);
    assert.equal(frame(1000), true);
    assert.equal(rects.length, 2 * 60);
    near(rects[0][3], -60);
    sound.frequencies = {};
    assert.equal(frame(9000), false);
    assert.equal(rects.length, 0);
  });

  it('lights whole LEDs', async () => {
    const { rects, frame } = await open('leds', {
      frequencies: { mix: -50 },
    });
    frame(1000);
    assert.equal(rects.length, 40);
    assert.equal(rects[0][3] % 12, -0);
  });
});
