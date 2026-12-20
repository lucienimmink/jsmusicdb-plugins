/**
 * Starter: the parts of a plugin in one example to copy from. This module
 * only tells the app what the plugin adds; each part has a module of its own:
 * - store.js: the remembered tracks, in plugin storage;
 * - page.js: the page at /plugins/starter/remembered;
 * - panel.js: the panel on the home page;
 * - overlay.js: the overlay on Now playing;
 * - similar.js: the dialog of the button on the artist page;
 * - manage.js: the page in Preferences › Plugins › Starter.
 * Everything defined here is listed under `contributes` in plugin.json.
 */
import { elementName } from './element.js';
import { drawDetails } from './overlay.js';
import { drawPanel } from './panel.js';
import { openSimilar } from './similar.js';
import { createStore } from './store.js';

export function activate(host) {
  const store = createStore(host);

  // `load` gets the module only when the page is first opened
  host.pages.define('/remembered{/:order}?', {
    element: elementName(host, 'page'),
    load: async () => (await import('./page.js')).define(host, store),
  });

  host.homePanels.define(
    'plays',
    (container, signal) => drawPanel(host, store, container, signal),
    {
      link: {
        path: `/plugins/${host.plugin.id}/remembered`,
        title: 'All remembered tracks',
      },
    },
  );

  host.nowPlayingActions.define('remember', {
    async run(track) {
      if (!track) return;
      await store.add([track]);
      host.notify(`Remembered ${track.title}`);
    },
  });

  host.nowPlayingOverlays.define('details', (container, signal) =>
    drawDetails(host, container, signal),
  );

  host.artistActions.define('similar', {
    // no button in an app without a Last.fm key
    available: () => host.lastfm.available,
    run: artist => openSimilar(host, artist),
  });

  host.albumActions.define('remember', {
    async run(album) {
      await store.add(await host.library.tracks(album.artist, album.name));
      host.notify(`Remembered ${album.name}`);
    },
  });

  host.settingsPages.define('manage', {
    element: elementName(host, 'manage'),
    load: async () => (await import('./manage.js')).define(host, store),
  });

  // what the app shows of the plugin follows its settings and its tracks
  const followSettings = () =>
    host.homePanels.setHidden('plays', !host.settings.get('homePanel'));
  followSettings();
  host.settings.on('change', followSettings);

  const followStore = async () => {
    const { length } = await store.list();
    host.settingsPages.setSubtitle(
      'manage',
      length === 1 ? '1 track' : `${length} tracks`,
    );
  };
  store.onChange(followStore, { signal: host.signal });
  return followStore();
}
