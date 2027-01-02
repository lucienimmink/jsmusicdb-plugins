/**
 * The styles, by what the setting calls them. Each was a plugin of its own
 * before JSMusicDB 6.0, with the skin that it `replaces`.
 */
export const STYLES = {
  'Adwaita (GNOME)': {
    stylesheet: 'styles/adwaita/skin.css',
    replaces: 'adwaita/adwaita',
  },
  'Adwaita Glass (GNOME)': {
    stylesheet: 'styles/adwaita/glass.css',
    replaces: 'adwaita/glass',
    modern: true,
  },
  'Breeze (KDE Plasma)': {
    stylesheet: 'styles/breeze/skin.css',
    replaces: 'breeze/breeze',
  },
  'Breeze Glass (KDE Plasma)': {
    stylesheet: 'styles/breeze/glass.css',
    replaces: 'breeze/glass',
    modern: true,
  },
  COSMIC: {
    stylesheet: 'styles/cosmic/skin.css',
    replaces: 'cosmic/cosmic',
  },
  'elementary (Pantheon)': {
    stylesheet: 'styles/elementary/skin.css',
    replaces: 'elementary/elementary',
  },
  'Greybird (Xfce)': {
    stylesheet: 'styles/greybird/skin.css',
    replaces: 'greybird/greybird',
  },
  'Menta (MATE)': {
    stylesheet: 'styles/menta/skin.css',
    replaces: 'menta/menta',
  },
  'Mint-Y (Cinnamon)': {
    stylesheet: 'styles/mint-y/skin.css',
    replaces: 'mint-y/mint-y',
    modern: true,
  },
  'Yaru (Ubuntu)': {
    stylesheet: 'styles/yaru/skin.css',
    replaces: 'yaru/yaru',
  },
};

/** One skin: another style is the same skin with another stylesheet. */
export function activate(host) {
  const define = () => {
    const { stylesheet, modern } =
      STYLES[host.settings.get('style')] ?? Object.values(STYLES)[0];
    host.skins.define('linux', {
      title: 'Linux',
      stylesheet,
      modern,
      // Preferences shows this setting below the choice of a skin
      styles: 'style',
      replaces: Object.fromEntries(
        Object.entries(STYLES).map(([style, { replaces }]) => [
          replaces,
          style,
        ]),
      ),
    });
  };
  define();
  host.settings.on('change', define);
}
