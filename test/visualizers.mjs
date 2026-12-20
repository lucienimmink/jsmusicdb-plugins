/**
 * Opens a plugin's visualizer, for tests: on a canvas that only keeps what is
 * called on it, in a window of 600 by 120.
 */
import { dom } from './dom.mjs';
import { mock } from 'node:test';
import { fakeHost, fakeVisualizer } from './fake-host.mjs';

/** A canvas context that keeps its calls as `[name, ...args]`. */
const fakeContext = () => {
  const calls = [];
  const context = { calls };
  for (const name of [
    'arc',
    'beginPath',
    'clearRect',
    'drawImage',
    'fill',
    'fillRect',
    'lineTo',
    'moveTo',
    'quadraticCurveTo',
    'stroke',
  ]) {
    context[name] = (...args) => void calls.push([name, ...args]);
  }
  context.createLinearGradient = () => ({ addColorStop() {} });
  return context;
};

export const openVisualizer = async (
  activate,
  id,
  { sound, player, art = 0 } = {},
) => {
  const contexts = new Map();
  mock.method(
    window.HTMLCanvasElement.prototype,
    'getContext',
    function getContext() {
      if (!contexts.has(this)) contexts.set(this, fakeContext());
      return contexts.get(this);
    },
  );
  const { prototype } = window.HTMLElement;
  mock.getter(prototype, 'clientWidth', function clientWidth() {
    return this.className === 'art' ? art : 600;
  });
  mock.getter(prototype, 'clientHeight', () => 120);
  const host = fakeHost({ ...dom, ...(player && { player }) });
  activate(host);
  const { visualizer, frame, abort } = fakeVisualizer({ sound });
  const container = document.createElement('div');
  document.body.append(container);
  await host.calls.nowPlayingVisualizers[id](container, visualizer);
  const root = container.shadowRoot;
  const canvas = root.querySelector('canvas');
  return {
    host,
    root,
    frame,
    abort,
    /** Draws a frame, and gives what it called on the canvas. */
    drawn(now) {
      const { calls } = contexts.get(canvas);
      calls.length = 0;
      frame(now);
      return [...calls];
    },
  };
};
