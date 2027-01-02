const FLUENT = { key: 'fluent/fluent', name: 'Fluent' };
const AQUA = { key: 'aqua/aqua', name: 'Aqua' };
const MATERIAL = {
  key: 'material-you/material-you',
  name: 'Material 3 Expressive',
};
// which desktop is a setting of that skin: a browser does not say
const LINUX = { key: 'linux/linux', name: 'Linux' };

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
export function skinFor(system) {
  switch (system) {
    case 'android':
    case 'chromeos':
      return MATERIAL;
    case 'windows':
      return FLUENT;
    case 'apple':
      return AQUA;
    case 'linux':
      return LINUX;
    default:
      return null;
  }
}

/** The app shows the skin, or its own look and a toast when it is missing. */
export function activate(host) {
  host.skins.define('system', {
    title: 'System',
    uses: skinFor(systemOf(globalThis.navigator)),
  });
}
