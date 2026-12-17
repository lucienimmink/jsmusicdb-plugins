import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activate } from '../plugins/loudness/index.js';
import { fakeHost } from './fake-host.mjs';

const start = async options => {
  const host = fakeHost({ plugin: { id: 'loudness' }, ...options });
  await activate(host);
  const toggle = () => host.calls.nowPlayingActions.toggle.run();
  return { host, eq: host.equalizer.state, toggle };
};

describe('loudness', () => {
  it('saves its preset and plays it with the equalizer on', async () => {
    const { host, eq, toggle } = await start();
    await toggle();
    const preset = eq.presets.find(each => each.id === eq.activePresetId);
    assert.equal(eq.enabled, true);
    assert.equal(preset.name, 'Loudness');
    assert.equal(preset.owner, 'loudness');
    assert.deepEqual(
      preset.bands.map(band => [band.type, band.frequency, band.gain]),
      [
        ['low-shelf', 100, 6],
        ['high-shelf', 10000, 3],
      ],
    );
    assert.deepEqual(host.calls.notify, ['Loudness on']);
  });

  it('turns the equalizer off again when it was off', async () => {
    const { host, eq, toggle } = await start();
    await toggle();
    await toggle();
    assert.equal(eq.enabled, false);
    assert.equal(eq.activePresetId, 'flat');
    // the preset stays, for next time
    assert.equal(eq.presets.length, 2);
    assert.deepEqual(host.calls.notify, ['Loudness on', 'Loudness off']);
  });

  it('plays the preset that played before', async () => {
    const { eq, toggle } = await start({
      equalizer: {
        enabled: true,
        activePresetId: 'hd600',
        presets: [
          { id: 'flat', name: 'Flat', autoPreamp: true, preamp: 0, bands: [] },
          {
            id: 'hd600',
            name: 'HD 600',
            autoPreamp: true,
            preamp: 0,
            bands: [],
          },
        ],
      },
    });
    await toggle();
    assert.notEqual(eq.activePresetId, 'hd600');
    await toggle();
    assert.equal(eq.activePresetId, 'hd600');
    assert.equal(eq.enabled, true);
  });

  it('saves its preset again when it was deleted', async () => {
    const { host, eq, toggle } = await start();
    await toggle();
    const first = eq.activePresetId;
    await toggle();
    await host.equalizer.deletePreset(first);
    await toggle();
    const preset = eq.presets.find(each => each.id === eq.activePresetId);
    assert.equal(preset.name, 'Loudness');
    assert.equal(eq.presets.length, 2);
  });
});
