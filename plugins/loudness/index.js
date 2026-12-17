/**
 * Loudness: an example of host.equalizer. A Now playing button switches
 * between a loudness curve, a preset this plugin saves, and the preset that
 * played before it. It needs `equalizer:write` in plugin.json.
 */
const PRESET = 'preset';
const BEFORE = 'before';

/** More bass and treble, as a loudness button on an amplifier. */
const LOUDNESS = {
  name: 'Loudness',
  autoPreamp: true,
  preamp: 0,
  source: 'Loudness plugin',
  bands: [
    { type: 'low-shelf', frequency: 100, q: 0.7, gain: 6, enabled: true },
    { type: 'high-shelf', frequency: 10000, q: 0.7, gain: 3, enabled: true },
  ],
};

export async function activate(host) {
  const { equalizer, storage } = host;

  /** The plugin's preset: saved once, and again if the user deleted it. */
  const preset = async () => {
    const id = await storage.get(PRESET);
    if (equalizer.presets().some(each => each.id === id)) return id;
    const saved = await equalizer.savePreset(LOUDNESS);
    await storage.set(PRESET, saved);
    return saved;
  };

  const isOn = async () =>
    equalizer.enabled && equalizer.active().id === (await storage.get(PRESET));

  host.nowPlayingActions.define('toggle', {
    async run() {
      if (await isOn()) {
        const before = await storage.get(BEFORE);
        const exists = equalizer.presets().some(each => each.id === before);
        await equalizer.activate(exists ? before : 'flat');
        if (!before || !exists) await equalizer.setEnabled(false);
        host.notify('Loudness off');
        return;
      }
      const id = await preset();
      await storage.set(BEFORE, equalizer.enabled ? equalizer.active().id : '');
      await equalizer.activate(id);
      await equalizer.setEnabled(true);
      host.notify('Loudness on');
    },
  });
}
