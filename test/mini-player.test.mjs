import { dom } from './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { activate } from '../plugins/mini-player/index.js';
import { clock } from '../plugins/mini-player/time.js';
import { fakeHost } from './fake-host.mjs';

const TRACK = { title: 'Ace of Spades', artist: 'Motörhead', duration: 167 };
const hosts = [];

/** The browser says whether the window is high. */
const setHigh = matches => {
  const query = Object.assign(new EventTarget(), { matches });
  window.matchMedia = () => query;
  return query;
};

const open = async ({ high = true, settings = { visualizer: true } } = {}) => {
  const query = setHigh(high);
  const player = { state: 'playing', time: 42, track: TRACK, art: '/art.jpg' };
  const host = fakeHost({ ...dom, settings, player });
  hosts.push(host);
  activate(host);
  const { run } = host.calls.nowPlayingActions.open;
  await run();
  const [opened] = host.calls.windows;
  const { container } = opened;
  const find = selector => container.querySelector(selector);
  return { host, player, query, run, opened, find };
};

afterEach(() => hosts.splice(0).forEach(host => host.abort()));

describe('the button', () => {
  it('is only there where the browser has floating windows', () => {
    const host = fakeHost({ floatingWindow: false });
    activate(host);
    assert.equal(host.calls.hidden.open, true);
  });

  it('closes the window that is open', async () => {
    const { host, run, opened } = await open();
    await run();
    assert.equal(opened.signal.aborted, true);
    assert.equal(host.calls.windows.length, 1);
    await run();
    assert.equal(host.calls.windows.length, 2);
  });
});

describe('the window', () => {
  it('shows the track and its art, and the next one', async () => {
    const { host, player, find } = await open();
    assert.equal(find('h1').textContent, 'Ace of Spades');
    assert.equal(find('.art').getAttribute('src'), '/art.jpg');
    assert.equal(find('.time').textContent, '0:42');

    player.track = { ...TRACK, title: 'Overkill' };
    host.emitPlayer('track-change', { track: player.track });
    assert.equal(find('h1').textContent, 'Overkill');
    player.art = undefined;
    host.emitPlayer('art-change', {});
    assert.equal(find('.art'), null);
  });

  it('has the buttons of the player', async () => {
    const { host, player, find } = await open();
    find('[aria-label="Next track"]').click();
    find('[aria-label="Previous track"]').click();
    find('[aria-label="Pause"]').click();
    assert.deepEqual(host.calls.controls, ['next', 'previous', 'toggle']);
    player.state = 'paused';
    host.emitPlayer('playback-state', { state: 'paused' });
    assert.ok(find('[aria-label="Play"]'));
  });

  it('seeks once the slider is let go', async () => {
    const { host, find } = await open();
    const slider = find('input');
    slider.value = '100';
    slider.dispatchEvent(new window.Event('input'));
    assert.deepEqual(host.calls.seek, []);
    // the music goes on, the slider stays where it is held
    host.emitPlayer('progress', { position: 43, duration: 167 });
    assert.equal(find('.time').textContent, '1:40');
    slider.dispatchEvent(new window.Event('change'));
    assert.deepEqual(host.calls.seek, [100]);
  });

  it('says so when nothing plays', async () => {
    const { host, player, find } = await open();
    player.state = 'stopped';
    host.emitPlayer('playback-state', { state: 'stopped' });
    assert.equal(find('[role=status]').textContent, 'Nothing plays.');
    assert.equal(find('input'), null);
  });
});

describe('the visualizer', () => {
  it('shows while the window is high and the setting is on', async () => {
    const { host, query, find } = await open();
    const [first] = host.calls.shownVisualizers;
    assert.equal(first.container, find('.visualizer'));

    query.matches = false;
    query.dispatchEvent(new Event('change'));
    assert.equal(first.signal.aborted, true);

    query.matches = true;
    query.dispatchEvent(new Event('change'));
    await host.settings.set('visualizer', false);
    assert.equal(host.calls.shownVisualizers.length, 2);
    assert.equal(host.calls.shownVisualizers[1].signal.aborted, true);
  });

  it('is not asked for in a low window', async () => {
    const { host } = await open({ high: false });
    assert.deepEqual(host.calls.shownVisualizers, []);
  });
});

it('writes the time as a clock', () => {
  assert.deepEqual([0, 187.9, 3727, NaN].map(clock), [
    '0:00',
    '3:07',
    '1:02:07',
    '0:00',
  ]);
});
