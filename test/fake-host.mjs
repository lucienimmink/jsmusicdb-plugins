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
  users = { lastfm: 'lastfm-user', listenbrainz: 'listenbrainz-user' },
  listenbrainz = async () => {
    throw new Error('ListenBrainz was not expected');
  },
  match = async queries => queries.map(() => undefined),
  search = async () => ({ artists: [], albums: [], tracks: [] }),
  track = async () => undefined,
  scrobble = async scrobbles => ({ accepted: scrobbles.length, ignored: 0 }),
  submit = async () => {},
  legacy = [],
  plugin = { id: 'test', version: '1.0.0' },
  // enough of host.lit and host.styles to define elements in Node; with
  // dom.mjs, pass the real Lit to render them
  lit = {
    LitElement: class {},
    html: () => '',
    css: () => '',
    render() {},
    nothing: '',
  },
  styles = {},
  // what plays: a test changes it, then tells the plugin with emitPlayer()
  player = { state: 'stopped', time: 0, track: undefined },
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
    homePanelLinks: {},
    listenbrainz: [],
    match: [],
    nowPlayingActions: {},
    nowPlayingOverlays: {},
    nowPlayingVisualizers: {},
    playlistSources: {},
    search: [],
    artistActions: {},
    albumActions: {},
    dialogs: [],
    settingsPages: {},
    subtitles: {},
    seek: [],
    notify: [],
  };
  const controller = new AbortController();
  const events = new EventTarget();
  const changes = new EventTarget();
  const playback = new EventTarget();
  const on =
    target =>
    (type, listener, { signal } = {}) =>
      target.addEventListener(type, event => listener(event.detail), {
        signal,
      });
  const emit = (target, type, detail) =>
    void target.dispatchEvent(new CustomEvent(type, { detail }));
  return {
    /** Tells the plugin of a lifecycle event, such as `account-change`. */
    emit: (type, detail = {}) => emit(events, type, detail),
    /** Tells the plugin of a playback event, such as `seek`. */
    emitPlayer: (type, detail = {}) => emit(playback, type, detail),
    calls,
    stored,
    signal: controller.signal,
    language,
    plugin,
    settings: {
      get: key => settings[key],
      set: async (key, value) => {
        settings[key] = value;
        emit(changes, 'change', { key, value });
      },
      on: on(changes),
      setHidden: (key, hidden) => void (calls.hidden[key] = hidden),
    },
    accounts: {
      ...accounts,
      user: async service => (accounts[service] ? users[service] : undefined),
    },
    on: on(events),
    library: {
      match: async queries => {
        calls.match.push(structuredClone(queries));
        return match(queries);
      },
      tracks: async () => [],
      search: async query => {
        calls.search.push(query);
        return search(query);
      },
      track: async id => track(id),
    },
    player: {
      on: (type, listener, options) => {
        calls.player[type] = listener;
        on(playback)(type, listener, options);
      },
      get state() {
        return player.state;
      },
      currentTrack: () => player.track,
      currentTime: () => player.time,
      seek: seconds => void calls.seek.push(seconds),
      playTracks: (ids, options) => void calls.played.push({ ids, options }),
    },
    homePanels: {
      define: (id, panel, { link } = {}) => {
        calls.homePanels[id] = panel;
        calls.homePanelLinks[id] = link;
      },
      setHidden: (id, hidden) => void (calls.hidden[id] = hidden),
    },
    nowPlayingActions: {
      define: (id, action) => void (calls.nowPlayingActions[id] = action),
    },
    nowPlayingOverlays: {
      define: (id, render) => void (calls.nowPlayingOverlays[id] = render),
    },
    nowPlayingVisualizers: {
      define: (id, render) => void (calls.nowPlayingVisualizers[id] = render),
    },
    playlistSources: {
      define: (id, render) => void (calls.playlistSources[id] = render),
      setHidden: (id, hidden) => void (calls.hidden[id] = hidden),
    },
    artistActions: {
      define: (id, action) => void (calls.artistActions[id] = action),
    },
    albumActions: {
      define: (id, action) => void (calls.albumActions[id] = action),
    },
    dialog: { open: options => void calls.dialogs.push(options) },
    settingsPages: {
      define: (id, page) => void (calls.settingsPages[id] = page),
      setSubtitle: (id, subtitle) => void (calls.subtitles[id] = subtitle),
    },
    lit,
    styles,
    pages: {
      define: (path, page) => void (calls.pages[path] = page),
    },
    scrobbling: {
      holdBack: holder => void calls.holdBack.push(holder),
    },
    storage: {
      get: async key => structuredClone(stored.get(key)),
      set: async (key, value) => void stored.set(key, structuredClone(value)),
      delete: async key => void stored.delete(key),
    },
    lastfm: {
      available: lastfmAvailable,
      get: async (method, params, options) => {
        calls.lastfm.push({ method, params, ...(options && { options }) });
        return lastfm(method, params);
      },
      scrobble: async scrobbles => {
        calls.scrobble.push(structuredClone(scrobbles));
        return scrobble(scrobbles);
      },
      takeLegacyScrobbles: async () => legacy.splice(0),
    },
    listenbrainz: {
      get: async (path, params) => {
        calls.listenbrainz.push({ path, params });
        return listenbrainz(path, params);
      },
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

/**
 * What the app gives a visualizer to draw with. A test sets what plays, per
 * channel, as `sound.frequencies` (dB) and `sound.samples`, and draws frames
 * with `frame(now)`.
 */
export function fakeVisualizer({ sampleRate = 48000, sound = {} } = {}) {
  const controller = new AbortController();
  let animation;
  let styled = false;
  return {
    abort: () => controller.abort(),
    /** Draws a frame, and returns whether anything still moves. */
    frame(now) {
      if (!styled) animation.style?.();
      styled = true;
      return animation.draw(now);
    },
    visualizer: {
      signal: controller.signal,
      sampleRate,
      analyser: ({ fftSize = 2048, channel = 'mix' } = {}) => ({
        fftSize,
        frequencies: () =>
          new Float32Array(fftSize / 2).fill(
            sound.frequencies?.[channel] ?? -Infinity,
          ),
        samples: () =>
          new Float32Array(fftSize).fill(sound.samples?.[channel] ?? 0),
      }),
      animate: next => void (animation = next),
    },
  };
}
