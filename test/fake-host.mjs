/**
 * A stand-in for the JSMusicDB host, enough to test a plugin's logic in
 * Node without the app. Only what the tests use; see the real API in
 * JSMusicDB's src/plugins/api.ts.
 */
export function fakeHost({
  settings = {},
  lastfm = async () => {
    throw new Error('Last.fm was not expected');
  },
  lastfmAvailable = true,
  musicbrainz = async () => {
    throw new Error('MusicBrainz was not expected');
  },
  language = 'en',
  accounts = { lastfm: true, listenbrainz: true },
  scrobble = async scrobbles => ({ accepted: scrobbles.length, ignored: 0 }),
  submit = async () => {},
  legacy = [],
  plugin = { id: 'test', version: '1.0.0' },
  equalizer = {
    enabled: false,
    activePresetId: 'flat',
    presets: [
      { id: 'flat', name: 'Flat', autoPreamp: true, preamp: 0, bands: [] },
    ],
  },
} = {}) {
  const stored = new Map();
  const calls = {
    lastfm: [],
    musicbrainz: [],
    scrobble: [],
    submit: [],
    hidden: {},
    pages: {},
    holdBack: [],
    player: {},
    played: [],
    homePanels: {},
    nowPlayingActions: {},
    notify: [],
  };
  const controller = new AbortController();
  return {
    calls,
    stored,
    signal: controller.signal,
    language,
    plugin,
    settings: {
      get: key => settings[key],
      on() {},
      setHidden: (key, hidden) => void (calls.hidden[key] = hidden),
    },
    accounts,
    on() {},
    player: {
      on: (type, listener) => void (calls.player[type] = listener),
      playTracks: (ids, options) => void calls.played.push({ ids, options }),
    },
    homePanels: {
      define: (id, panel) => void (calls.homePanels[id] = panel),
    },
    nowPlayingActions: {
      define: (id, action) => void (calls.nowPlayingActions[id] = action),
    },
    // enough of host.lit and host.styles to define elements in Node
    lit: {
      LitElement: class {},
      html: () => '',
      css: () => '',
      render() {},
      nothing: '',
    },
    styles: {},
    pages: {
      define: (path, page) => void (calls.pages[path] = page),
    },
    scrobbling: {
      holdBack: holder => void calls.holdBack.push(holder),
    },
    storage: {
      get: async key => structuredClone(stored.get(key)),
      set: async (key, value) => void stored.set(key, structuredClone(value)),
    },
    lastfm: {
      available: lastfmAvailable,
      get: async (method, params) => {
        calls.lastfm.push({ method, params });
        return lastfm(method, params);
      },
      scrobble: async scrobbles => {
        calls.scrobble.push(structuredClone(scrobbles));
        return scrobble(scrobbles);
      },
      takeLegacyScrobbles: async () => legacy.splice(0),
    },
    listenbrainz: {
      submit: async listens => {
        calls.submit.push(structuredClone(listens));
        return submit(listens);
      },
    },
    musicbrainz: {
      get: async (path, params) => {
        calls.musicbrainz.push({ path, params });
        return musicbrainz(path, params);
      },
    },
    // the equalizer's settings as the app keeps them, without its limits
    equalizer: {
      state: equalizer,
      get enabled() {
        return equalizer.enabled;
      },
      setEnabled: async enabled => void (equalizer.enabled = enabled),
      presets: () => structuredClone(equalizer.presets),
      active: () =>
        structuredClone(
          equalizer.presets.find(
            preset => preset.id === equalizer.activePresetId,
          ),
        ),
      activate: async id => {
        if (!equalizer.presets.some(preset => preset.id === id)) {
          throw new Error(`There is no preset ${id}`);
        }
        equalizer.activePresetId = id;
      },
      savePreset: async preset => {
        const id = preset.id ?? `preset-${equalizer.presets.length}`;
        equalizer.presets.push({
          ...structuredClone(preset),
          id,
          owner: plugin.id,
        });
        return id;
      },
      deletePreset: async id => {
        equalizer.presets = equalizer.presets.filter(
          preset => preset.id !== id,
        );
      },
    },
    // the tests check what the plugin keeps, not the app's sanitizer
    sanitize: html => html,
    notify: message => void calls.notify.push(message),
  };
}
