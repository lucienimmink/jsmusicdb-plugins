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

const LYRICS = { key: 'lyrics/lyrics', title: 'Lyrics', icon: '/icon.svg' };

const open = async ({
  high = true,
  settings = { visualizer: true },
  overlays = [],
} = {}) => {
  const query = setHigh(high);
  const player = { state: 'playing', time: 42, track: TRACK, art: '/art.jpg' };
  const host = fakeHost({ ...dom, settings, player, overlays });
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
    assert.equal(find('.art img').getAttribute('src'), '/art.jpg');
    assert.equal(find('.play-time').textContent, '0:42');

    player.track = { ...TRACK, title: 'Overkill' };
    host.emitPlayer('track-change', { track: player.track });
    assert.equal(find('h1').textContent, 'Overkill');
    player.art = undefined;
    host.emitPlayer('art-change', {});
    assert.equal(find('.art'), null);
  });

  it('leads to the app from the art and the titles', async () => {
    const { host, player, find } = await open();
    find('.art').click();
    find('h1').click();
    player.track = undefined;
    host.emitPlayer('track-change', {});
    find('.titles').click();
    assert.deepEqual(host.calls.shownApp, ['/playing', '/playing', undefined]);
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

  it('has the blurred art of the app behind it', async () => {
    const { host, find } = await open();
    assert.equal(host.calls.backdrops.length, 1);
    assert.equal(host.calls.backdrops[0].element, find('.backdrop'));
    assert.ok(find('.player-glass'));
  });

  it("has the app's own seek bar, between the times", async () => {
    const { host, opened, find } = await open();
    const [{ element, signal }] = host.calls.seekBars;
    assert.equal(find('.seek').children[1], element);
    assert.equal(signal, opened.signal);
    // the same one as the music goes on
    host.emitPlayer('progress', { position: 43, duration: 167 });
    assert.equal(find('.seek').children[1], element);
  });

  it('says so when nothing plays', async () => {
    const { host, player, find } = await open();
    player.state = 'stopped';
    host.emitPlayer('playback-state', { state: 'stopped' });
    assert.equal(find('[role=status]').textContent.trim(), 'Nothing plays.');
    assert.equal(find('.seek'), null);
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

describe('what other plugins add', () => {
  it('is in the menu of the app, in a high window only', async () => {
    const { host, query, find } = await open();
    const [{ container }] = host.calls.menus;
    assert.equal(find('.extras'), container);
    query.matches = false;
    query.dispatchEvent(new Event('change'));
    assert.equal(find('.extras'), null);
  });

  it('opens with the right mouse button', async () => {
    const { host, find } = await open();
    const event = new window.Event('contextmenu', { bubbles: true });
    find('.titles').dispatchEvent(event);
    assert.deepEqual(host.calls.menus[0].opened, [event]);
  });

  it('can show in place of the visualizer, such as lyrics', async () => {
    const { host, opened, find } = await open({ overlays: [LYRICS] });
    const { shownVisualizers, shownOverlays } = host.calls;
    const [{ onOverlay }] = host.calls.menus;
    const art = () =>
      opened.container.style.getPropertyValue('--now-playing-art');

    onOverlay(LYRICS.key);
    assert.equal(shownVisualizers[0].signal.aborted, true);
    assert.equal(shownOverlays[0].key, LYRICS.key);
    assert.equal(shownOverlays[0].container, find('.visualizer'));
    assert.equal(art(), 'small');
    assert.equal(await host.storage.get('overlay'), LYRICS.key);

    onOverlay(undefined);
    assert.equal(shownOverlays[0].signal.aborted, true);
    assert.equal(shownVisualizers.length, 2);
    assert.equal(art(), '');
  });

  it('closes with the button in its title bar', async () => {
    const { host } = await open({ overlays: [LYRICS] });
    const { menus, shownOverlays, shownVisualizers } = host.calls;
    menus[0].onOverlay(LYRICS.key);
    menus[0].overlay = LYRICS.key;
    shownOverlays[0].onClose();
    assert.equal(shownOverlays[0].signal.aborted, true);
    assert.equal(shownVisualizers.length, 2);
    assert.equal(menus[0].overlay, undefined);
    assert.equal(await host.storage.get('overlay'), '');
  });

  it('still shows when the window opens again', async () => {
    const { host, run } = await open({ overlays: [LYRICS] });
    host.calls.menus[0].onOverlay(LYRICS.key);
    await run();
    await run();
    assert.equal(host.calls.menus[1].overlay, LYRICS.key);
    assert.equal(host.calls.shownOverlays.length, 2);
  });

  it('makes way for the visualizer when its plugin goes', async () => {
    const overlays = [LYRICS];
    const { host } = await open({ overlays });
    host.calls.menus[0].onOverlay(LYRICS.key);
    overlays.pop();
    host.emitOverlays();
    assert.equal(host.calls.shownOverlays[0].signal.aborted, true);
    assert.equal(host.calls.shownVisualizers.length, 2);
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
