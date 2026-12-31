/**
 * AutoEQ: a page in the plugin's settings to choose headphones on, whose
 * correction becomes a preset of the equalizer. What AutoEQ has is read in
 * profiles.js.
 */
import { createProfiles } from './profiles.js';

const CHOSEN = 'chosen';

export async function activate(host) {
  const { equalizer, storage } = host;
  const profiles = createProfiles(host);

  const subtitle = chosen =>
    host.settingsPages.setSubtitle(
      'headphones',
      chosen ? chosen.name : 'None chosen',
    );

  /** The headphones chosen last, while their preset is still there. */
  const chosen = async () => {
    const last = await storage.get(CHOSEN);
    return last && equalizer.presets().some(({ id }) => id === last.preset)
      ? last
      : undefined;
  };

  const choose = async profile => {
    const parsed = equalizer.parse(
      await profiles.text(profile),
      `${profile.name} ParametricEQ.txt`,
    );
    const before = await chosen();
    const preset = await equalizer.savePreset({
      ...(before && { id: before.preset }),
      name: profile.name,
      autoPreamp: parsed.preamp === undefined,
      preamp: parsed.preamp ?? 0,
      bands: parsed.bands,
      source: `AutoEQ, measured by ${profile.by}`,
    });
    await storage.set(CHOSEN, { ...profile, preset });
    await equalizer.activate(preset);
    await equalizer.setEnabled(true);
    subtitle(profile);
    host.notify(`The equalizer is set for ${profile.name}`);
  };

  const clear = async () => {
    const last = await chosen();
    if (last) {
      // Flat plays then, as when it was off
      await equalizer.deletePreset(last.preset);
    }
    await storage.delete(CHOSEN);
    subtitle();
  };

  host.settingsPages.define('headphones', {
    element: 'autoeq-headphones',
    load: async () =>
      (await import('./page.js')).define(host, {
        list: profiles.list,
        chosen,
        choose,
        clear,
      }),
  });
  subtitle(await chosen());
}
