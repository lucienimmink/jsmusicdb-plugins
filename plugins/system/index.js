const FLUENT = { key: 'fluent/fluent', name: 'Fluent' };
const AQUA = { key: 'aqua/aqua', name: 'Aqua' };
const MATERIAL = {
  key: 'material-you/material-you',
  name: 'Material 3 Expressive',
};
/** By desktop. */
const LINUX = {
  GNOME: { key: 'adwaita/adwaita', name: 'Adwaita' },
  Ubuntu: { key: 'yaru/yaru', name: 'Yaru' },
  'KDE Plasma': { key: 'breeze/breeze', name: 'Breeze' },
  Cinnamon: { key: 'mint-y/mint-y', name: 'Mint-Y' },
  Xfce: { key: 'greybird/greybird', name: 'Greybird' },
  MATE: { key: 'menta/menta', name: 'Menta' },
  Pantheon: { key: 'elementary/elementary', name: 'elementary' },
  COSMIC: { key: 'cosmic/cosmic', name: 'COSMIC' },
};

/** What the setting calls a desktop: its skin, by the name of the plugin. */
export const optionOf = desktop =>
  LINUX[desktop].name === desktop
    ? desktop
    : `${LINUX[desktop].name} (${desktop})`;

/** The system the app runs on, as far as the browser says. */
export function systemOf({ userAgent = '', userAgentData } = {}) {
  const system = `${userAgentData?.platform ?? ''} ${userAgent}`;
  // Android says Linux as well, and an iPad says Macintosh
  if (/android/i.test(system)) return 'android';
  if (/chrome ?os|chromium os|\bCrOS\b/i.test(system)) return 'chromeos';
  if (/windows/i.test(system)) return 'windows';
  if (/mac ?os|macintosh|iphone|ipad|ipod/i.test(system)) return 'apple';
  return /linux|x11/i.test(system) ? 'linux' : 'other';
}

/** The skin for a system; null is JSMusicDB's own look. */
export function skinFor(system, linuxOption) {
  switch (system) {
    case 'android':
    case 'chromeos':
      return MATERIAL;
    case 'windows':
      return FLUENT;
    case 'apple':
      return AQUA;
    case 'linux':
      return (
        Object.entries(LINUX).find(([desktop]) =>
          [optionOf(desktop), desktop].includes(linuxOption),
        )?.[1] ?? null
      );
    default:
      return null;
  }
}

/** The app shows the skin, or its own look and a toast when it is missing. */
export function activate(host) {
  const system = systemOf(globalThis.navigator);
  const define = () =>
    host.skins.define('system', {
      title: 'System',
      uses: skinFor(system, host.settings.get('linux')),
    });
  define();
  host.settings.on('change', define);
  // up to 1.1.0 the setting had only the desktop's name
  const chosen = host.settings.get('linux');
  if (chosen in LINUX && optionOf(chosen) !== chosen) {
    void host.settings.set('linux', optionOf(chosen));
  }
  // an app before 6.0 can only hide it
  if (!host.settings.setUnavailable) {
    host.settings.setHidden('linux', system !== 'linux');
  } else if (system !== 'linux') {
    host.settings.setUnavailable('linux', 'This device does not run Linux');
  }
}
