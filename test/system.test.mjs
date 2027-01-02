import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { skinFor, systemOf } from '../plugins/system/index.js';
import { pluginsDir } from '../scripts/plugins.mjs';
import { fakeHost } from './fake-host.mjs';

const AGENTS = {
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
  apple: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1',
  android: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36',
  chromeos: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
};

describe('system', () => {
  it('knows the system from the user agent', () => {
    for (const [system, userAgent] of Object.entries(AGENTS)) {
      assert.equal(systemOf({ userAgent }), system);
    }
    assert.equal(
      systemOf({
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      }),
      'apple',
    );
    assert.equal(systemOf({ userAgentData: { platform: 'macOS' } }), 'apple');
    assert.equal(systemOf(undefined), 'other');
  });

  it('has the app its own look on what it does not know', () => {
    assert.equal(skinFor('linux').key, 'linux/linux');
    assert.equal(skinFor('other'), null);
  });

  it('only names skins that this repository has', async () => {
    for (const system of Object.keys(AGENTS)) {
      const uses = skinFor(system);
      const [plugin, skin] = uses.key.split('/');
      const host = fakeHost();
      const module = await import(path.join(pluginsDir, plugin, 'index.js'));
      module.activate(host);
      assert.equal(host.calls.skins[skin].title, uses.name);
      assert.ok(host.calls.skins[skin].stylesheet);
    }
  });
});
