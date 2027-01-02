import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activate, STYLES } from '../plugins/linux/index.js';
import { pluginFiles, readManifest } from '../scripts/plugins.mjs';
import { fakeHost } from './fake-host.mjs';

describe('linux', () => {
  it('has a stylesheet for every option, and only those', async () => {
    const { contributes } = await readManifest('linux');
    const [{ options }] = contributes.settings;
    assert.deepEqual(Object.keys(STYLES), options);
    const files = await pluginFiles('linux');
    for (const { stylesheet } of Object.values(STYLES)) {
      assert.ok(files.includes(stylesheet), stylesheet);
    }
  });

  it('keeps what the styles are made of out of the zip', async () => {
    const files = await pluginFiles('linux');
    assert.ok(files.includes('styles/breeze/icons-license.txt'));
    assert.ok(!files.some(file => /\/(icons|variants)\//.test(file)));
  });

  it('follows its setting, as one skin', async () => {
    const host = fakeHost({ settings: { style: 'Adwaita (GNOME)' } });
    activate(host);
    assert.equal(host.calls.skins.linux.stylesheet, 'styles/adwaita/skin.css');
    await host.settings.set('style', 'Breeze Glass (KDE Plasma)');
    assert.deepEqual(Object.keys(host.calls.skins), ['linux']);
    assert.equal(host.calls.skins.linux.stylesheet, 'styles/breeze/glass.css');
    assert.equal(host.calls.skins.linux.modern, true);
  });

  it('takes the place of the skins that were plugins', () => {
    const host = fakeHost();
    activate(host);
    const { replaces } = host.calls.skins.linux;
    assert.equal(replaces['mint-y/mint-y'], 'Mint-Y (Cinnamon)');
    assert.equal(replaces['breeze/glass'], 'Breeze Glass (KDE Plasma)');
    assert.equal(Object.keys(replaces).length, 10);
  });
});
