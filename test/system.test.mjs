import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  activate,
  optionOf,
  skinFor,
  systemOf,
} from '../plugins/system/index.js';
import { pluginsDir, readManifest } from '../scripts/plugins.mjs';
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

  it('has Adwaita on GNOME and Breeze on KDE', () => {
    assert.equal(skinFor('linux', 'Adwaita (GNOME)').key, 'adwaita/adwaita');
    assert.equal(skinFor('linux', 'Breeze (KDE Plasma)').key, 'breeze/breeze');
    assert.equal(skinFor('other'), null);
  });

  it('only names skins that this repository has', async () => {
    const { contributes } = await readManifest('system');
    const desktops = contributes.settings[0].options;
    for (const uses of [
      ...['windows', 'apple', 'android', 'chromeos'].map(name => skinFor(name)),
      ...desktops.map(desktop => skinFor('linux', desktop)),
    ]) {
      const [plugin, skin] = uses.key.split('/');
      const host = fakeHost();
      const module = await import(path.join(pluginsDir, plugin, 'index.js'));
      module.activate(host);
      assert.equal(host.calls.skins[skin].title, uses.name);
      assert.ok(host.calls.skins[skin].stylesheet);
    }
  });

  it('follows its setting', async () => {
    const host = fakeHost({ settings: { linux: 'Adwaita (GNOME)' } });
    activate(host);
    const before = host.calls.skins.system;
    await host.settings.set('linux', 'Breeze (KDE Plasma)');
    assert.notEqual(host.calls.skins.system, before);
  });

  it('has its options by the name of the skin', async () => {
    const { contributes } = await readManifest('system');
    for (const option of contributes.settings[0].options) {
      const { key } = skinFor('linux', option);
      // as the plugin is called in the list in Preferences
      const { name } = await readManifest(key.split('/')[0]);
      assert.equal(option.split(' (')[0], name);
    }
  });

  it('keeps a desktop chosen in an earlier version', async () => {
    const host = fakeHost({ settings: { linux: 'KDE Plasma' } });
    activate(host);
    assert.equal(host.settings.get('linux'), optionOf('KDE Plasma'));
    assert.equal(host.settings.get('linux'), 'Breeze (KDE Plasma)');
    assert.equal(skinFor('linux', 'KDE Plasma').key, 'breeze/breeze');
  });
});
