import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/webhook-scrobbler/index.js';
import { fakeHost, trackId } from './fake-host.mjs';

const track = {
  id: trackId('RadioheadOK Computer11Airbagflac'),
  title: 'Airbag',
  artist: 'Radiohead',
};

const stubFetch = (status = 200) =>
  mock.method(globalThis, 'fetch', async () => new Response('', { status }));

const start = settings => {
  const host = fakeHost({ settings });
  activate(host);
  return host;
};

describe('webhook scrobbler', () => {
  afterEach(() => mock.restoreAll());

  it('posts a scrobble as JSON to the URL', async () => {
    const fetch = stubFetch();
    const host = start({ url: 'https://example.com/hook' });
    await host.calls.player.scrobble({ track, loved: true, listenedAt: 100 });
    assert.equal(fetch.mock.callCount(), 1);
    const [url, init] = fetch.mock.calls[0].arguments;
    assert.equal(url, 'https://example.com/hook');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(init.body), {
      event: 'scrobble',
      track,
      loved: true,
      listenedAt: 100,
    });
  });

  it('sends the track id as the app has it, 16 hex characters', async () => {
    const fetch = stubFetch();
    const host = start({ url: 'https://example.com/hook' });
    await host.calls.player.scrobble({ track, loved: false, listenedAt: 1 });
    const { track: sent } = JSON.parse(fetch.mock.calls[0].arguments[1].body);
    assert.match(sent.id, /^[0-9a-f]{16}$/);
    assert.equal(sent.id, track.id);
  });

  it('sends nothing without a URL, or with one that is not http', async () => {
    const fetch = stubFetch();
    for (const url of ['', '  ', 'ftp://example.com', 'javascript:alert(1)']) {
      const host = start({ url });
      await host.calls.player.scrobble({ track, loved: false, listenedAt: 1 });
    }
    assert.equal(fetch.mock.callCount(), 0);
  });

  it('sends now playing only when switched on', async () => {
    const fetch = stubFetch();
    const off = start({ url: 'https://example.com/hook', nowPlaying: false });
    off.calls.player['track-change']({ track });
    assert.equal(fetch.mock.callCount(), 0);

    const on = start({ url: 'https://example.com/hook', nowPlaying: true });
    on.calls.player['track-change']({ track });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fetch.mock.callCount(), 1);
    assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
      event: 'now-playing',
      track,
    });
  });

  it('logs a failed request instead of throwing', async () => {
    stubFetch(500);
    const warn = mock.method(console, 'warn', () => {});
    const host = start({ url: 'https://example.com/hook' });
    await host.calls.player.scrobble({ track, loved: false, listenedAt: 1 });
    assert.equal(warn.mock.callCount(), 1);
  });
});
