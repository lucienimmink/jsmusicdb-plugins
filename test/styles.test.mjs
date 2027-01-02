import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { pluginFiles, pluginsDir, readManifest } from '../scripts/plugins.mjs';
import { fakeHost } from './fake-host.mjs';

/** The skins after a system with a style for each of its versions. */
const SKINS = {
  windows: { was: 'fluent/fluent', old: 'Windows 98' },
  macos: { was: 'aqua/aqua', old: 'Cheetah (10.0)' },
  android: { was: 'material-you/material-you', old: 'Holo (Android 4)' },
};

for (const [id, { was, old }] of Object.entries(SKINS)) {
  describe(id, async () => {
    const { activate, STYLES } = await import(
      path.join(pluginsDir, id, 'index.js')
    );

    it('has a stylesheet for every option, and only those', async () => {
      const { contributes } = await readManifest(id);
      const [{ options, default: first }] = contributes.settings;
      assert.deepEqual(Object.keys(STYLES), options);
      assert.equal(first, options[0]);
      const files = await pluginFiles(id);
      const sheets = Object.values(STYLES).map(({ stylesheet }) => stylesheet);
      assert.deepEqual(
        files.filter(file => file.endsWith('.css')).sort(),
        sheets.sort(),
      );
    });

    it('follows its setting, as one skin', async () => {
      const host = fakeHost({ settings: { style: Object.keys(STYLES)[0] } });
      activate(host);
      assert.equal(host.calls.skins[id].stylesheet, 'skin.css');
      await host.settings.set('style', old);
      assert.deepEqual(Object.keys(host.calls.skins), [id]);
      assert.equal(host.calls.skins[id].stylesheet, STYLES[old].stylesheet);
      assert.equal(!!host.calls.skins[id].modern, false);
    });

    it('takes the place of the plugin it was', () => {
      const host = fakeHost();
      activate(host);
      const { replaces, styles } = host.calls.skins[id];
      assert.equal(styles, 'style');
      assert.deepEqual(replaces, { [was]: Object.keys(STYLES)[0] });
    });
  });
}
