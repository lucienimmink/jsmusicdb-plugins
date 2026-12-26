import { dom, text, until } from './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { activate } from '../plugins/volume/index.js';
import { fakeHost } from './fake-host.mjs';

const TV = { id: 'cast:tv', name: 'Living room TV' };
const hosts = [];

const start = async ({ target, kept, ...volume } = {}) => {
  const state = {
    available: true,
    canMute: true,
    level: 1,
    muted: false,
    ...volume,
  };
  const player = { state: 'playing', time: 0, target };
  const host = fakeHost({ ...dom, volume: state, player });
  hosts.push(host);
  if (kept !== undefined) host.stored.set('volume', kept);
  await activate(host);
  return { host, state, player };
};

const show = async host => {
  const container = document.createElement('div');
  document.body.append(container);
  host.calls.nowPlayingOverlays.volume(container);
  const slider = container.firstElementChild;
  await slider.updateComplete;
  return slider;
};
const find = (slider, selector) => slider.shadowRoot.querySelector(selector);
const slideTo = (slider, value) => {
  const input = find(slider, 'input');
  input.value = String(value);
  input.dispatchEvent(new window.Event('input'));
};

afterEach(() => {
  document.body.replaceChildren();
  hosts.splice(0).forEach(host => host.abort());
});

describe('the button on Now playing', () => {
  it('is there while the volume can be changed', async () => {
    const { host, state } = await start();
    assert.equal(host.calls.hidden.volume, false);
    assert.deepEqual(host.calls.overlayOptions.volume, { onTop: true });

    state.available = false;
    host.emitVolume();
    assert.equal(host.calls.hidden.volume, true);
  });
});

describe('the volume of this device', () => {
  it('is what it was the last time', async () => {
    const { host } = await start({ kept: 0.4 });
    assert.deepEqual(host.calls.volume, [{ level: 0.4 }]);
  });

  it('is left alone the first time', async () => {
    const { host } = await start();
    assert.deepEqual(host.calls.volume, []);
  });

  it('waits while another device plays', async () => {
    const { host, player } = await start({ kept: 0.4, target: TV });
    host.emitVolume();
    assert.deepEqual(host.calls.volume, []);

    player.target = undefined;
    host.emitPlayer('target-change', {});
    assert.deepEqual(host.calls.volume, [{ level: 0.4 }]);
    host.emitPlayer('target-change', {});
    assert.equal(host.calls.volume.length, 1);
  });

  it('is kept, but not that of another device', async () => {
    const { host, player } = await start();
    await host.volume.setLevel(0.3);
    await until(() => assert.equal(host.stored.get('volume'), 0.3));

    player.target = TV;
    await host.volume.setLevel(0.9);
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(host.stored.get('volume'), 0.3);
  });
});

describe('the slider', () => {
  it('shows and sets the volume', async () => {
    const { host } = await start({ level: 0.55 });
    const slider = await show(host);
    assert.equal(find(slider, 'input').value, '55');
    assert.deepEqual(text(slider, 'output'), ['55%']);

    slideTo(slider, 20);
    await until(() => assert.deepEqual(text(slider, 'output'), ['20%']));
    assert.deepEqual(host.calls.volume, [{ level: 0.2 }]);
  });

  it('mutes, and is heard again once it moves', async () => {
    const { host, state } = await start();
    const slider = await show(host);
    find(slider, 'button').click();
    await until(() => assert.equal(find(slider, 'button').title, 'Unmute'));
    assert.equal(state.muted, true);

    slideTo(slider, 50);
    await until(() => assert.equal(state.muted, false));
  });

  it('names the other device, and does not guess its volume', async () => {
    const { host } = await start({
      target: TV,
      level: undefined,
      canMute: false,
    });
    const slider = await show(host);
    assert.deepEqual(text(slider, '.target'), ['Living room TV']);
    assert.deepEqual(text(slider, 'output'), ['–']);
    assert.equal(
      find(slider, 'input').getAttribute('aria-valuetext'),
      'Unknown',
    );
    assert.equal(find(slider, 'button'), null);
  });

  it('says so when the volume could not be changed', async () => {
    const { host } = await start();
    host.volume.setLevel = async () => {
      throw new Error('offline');
    };
    slideTo(await show(host), 20);
    await until(() =>
      assert.deepEqual(host.calls.notify, ['The volume could not be changed']),
    );
  });
});
