import { createHash } from 'node:crypto';

/**
 * The track id of a key string, as in JSMusicDB's collection format 2: the
 * first 16 hex characters of its SHA-1. Tests give tracks such ids.
 */
export const trackId = key =>
  createHash('sha1').update(key, 'utf8').digest('hex').slice(0, 16);

/** The id the same track had in format 1: base64 of its key string. */
export const formatOneId = key => Buffer.from(key, 'utf8').toString('base64');

const FORMAT_2_ID = /^[0-9a-f]{16}$/;

/**
 * The format 2 id of a format 1 id, as MusicDBCore's `trackIdFromV1`;
 * undefined for anything else.
 */
export const trackIdFromV1 = id => {
  if (!id || FORMAT_2_ID.test(id) || !/^[A-Za-z0-9+/]+={0,2}$/.test(id)) {
    return undefined;
  }
  if (id.length % 4) return undefined;
  return createHash('sha1')
    .update(Buffer.from(id, 'base64'))
    .digest('hex')
    .slice(0, 16);
};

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
  artists = async () => [],
  albums = async () => [],
  tracks = async () => [],
  scrobble = async scrobbles => ({ accepted: scrobbles.length, ignored: 0 }),
  submit = async () => {},
  legacy = [],
  // an app from 5.16 on: its plugins add the services to scrobble to
  send,
  limits = {},
  recent = async () => [],
  lastfmCall = async () => {
    throw new Error('A signed Last.fm call was not expected');
  },
  plugin = { id: 'test', version: '1.0.0' },
  // whether the browser has windows that float over other apps
  floatingWindow = true,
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
  // the volume where the music plays: a test changes it as `player`, then
  // tells the plugin with emitVolume()
  volume = { available: true, canMute: true, level: 1, muted: false },
  // what other plugins show on Now playing: { key, title, icon }; a test
  // changes it, then tells the plugin with emitOverlays()
  overlays = [],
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
    scrobbler: undefined,
    handOver: undefined,
    send: [],
    recent: [],
    lastfmCalls: [],
    player: {},
    played: [],
    homePanels: {},
    homePanelLinks: {},
    listenbrainz: [],
    match: [],
    nowPlayingActions: {},
    nowPlayingOverlays: {},
    overlayOptions: {},
    nowPlayingVisualizers: {},
    seekBars: [],
    backdrops: [],
    shownOverlays: [],
    menus: [],
    shownApp: [],
    skins: {},
    playlistSources: {},
    search: [],
    artistActions: {},
    albumActions: {},
    trackActions: {},
    artSources: {},
    artistPanels: {},
    queueProviders: {},
    paused: 0,
    dialogs: [],
    windows: [],
    shownVisualizers: [],
    controls: [],
    settingsPages: {},
    subtitles: {},
    seek: [],
    volume: [],
    notify: [],
  };
  const controller = new AbortController();
  const events = new EventTarget();
  const changes = new EventTarget();
  const playback = new EventTarget();
  const volumes = new EventTarget();
  const overlayChanges = new EventTarget();
  const services = new EventTarget();
  const changeVolume = change => {
    calls.volume.push(change);
    Object.assign(volume, change);
    emit(volumes, 'change', { ...volume });
  };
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
    /** Tells the plugin that the volume, or where it is for, changed. */
    emitVolume: () => emit(volumes, 'change', { ...volume }),
    /** Tells the plugin that the overlays of others changed. */
    emitOverlays: () => emit(overlayChanges, 'change', {}),
    /** Tells the plugin that a service to scrobble to started or stopped. */
    emitServices: () => emit(services, 'change', {}),
    /** The app stops the plugin. */
    abort: () => controller.abort(),
    calls,
    stored,
    signal: controller.signal,
    language,
    plugin,
    apiVersion: '5.16.0',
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
      // undefined in an app from before 5.16
      get linked() {
        return send && Object.keys(accounts).filter(id => accounts[id]);
      },
      name: service => `The ${service}`,
      user: async service => (accounts[service] ? users[service] : undefined),
    },
    on: on(events),
    library: {
      match: async queries => {
        calls.match.push(structuredClone(queries));
        return match(queries);
      },
      tracks: async (artist, album) => tracks(artist, album),
      artists: async () => artists(),
      albums: async artist => albums(artist),
      search: async query => {
        calls.search.push(query);
        return search(query);
      },
      // as the app: an id from before format 2 finds the track by its new id
      track: async id => {
        const found = await track(id);
        if (found) return found;
        const converted = trackIdFromV1(id);
        return converted ? track(converted) : undefined;
      },
    },
    player: {
      on: (type, listener, options) => {
        calls.player[type] = listener;
        on(playback)(type, listener, options);
      },
      get state() {
        return player.state;
      },
      get target() {
        return player.target;
      },
      showBackdrop: (element, { signal } = {}) =>
        void calls.backdrops.push({ element, signal }),
      showSeekBar: (element, { signal } = {}) =>
        void calls.seekBars.push({ element, signal }),
      get art() {
        return player.art;
      },
      previous: () => void calls.controls.push('previous'),
      next: () => void calls.controls.push('next'),
      togglePlayPause: () => void calls.controls.push('toggle'),
      currentTrack: () => player.track,
      currentTime: () => player.time,
      seek: seconds => void calls.seek.push(seconds),
      pause: () => {
        calls.paused++;
        player.state = 'paused';
      },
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
      setHidden: (id, hidden) => void (calls.hidden[id] = hidden),
    },
    nowPlayingMenu: {
      show: (container, options) => {
        const menu = { container, ...options, opened: [] };
        calls.menus.push(menu);
        return { open: event => void menu.opened.push(event) };
      },
    },
    nowPlayingOverlays: {
      define: (id, render, options) => {
        calls.nowPlayingOverlays[id] = render;
        calls.overlayOptions[id] = options;
      },
      setHidden: (id, hidden) => void (calls.hidden[id] = hidden),
      list: () => overlays,
      on: on(overlayChanges),
      show: (key, container, { signal }) =>
        void calls.shownOverlays.push({ key, container, signal }),
    },
    skins: { define: (id, skin) => void (calls.skins[id] = skin) },
    nowPlayingVisualizers: {
      define: (id, render) => void (calls.nowPlayingVisualizers[id] = render),
      show: async (container, { signal }) =>
        void calls.shownVisualizers.push({ container, signal }),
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
    trackActions: {
      define: (id, action) => void (calls.trackActions[id] = action),
    },
    artSources: {
      define: (id, source) => void (calls.artSources[id] = source),
    },
    artistPanels: {
      define: (id, panel) => void (calls.artistPanels[id] = panel),
    },
    queueProviders: {
      define: (id, provider) => void (calls.queueProviders[id] = provider),
    },
    dialog: { open: options => void calls.dialogs.push(options) },
    // the window is the page of the test
    floatingWindow: {
      available: floatingWindow,
      showApp: path => void calls.shownApp.push(path),
      open: async options => {
        const closing = new AbortController();
        const signal = AbortSignal.any([controller.signal, closing.signal]);
        const container = document.createElement('div');
        const opened = { ...options, container, signal };
        calls.windows.push(opened);
        await options.render(container, signal);
        return { close: () => closing.abort(), signal };
      },
    },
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
      // without `send` it is an app from before 5.16
      ...(send && {
        define: scrobbler => void (calls.scrobbler = scrobbler),
        handOver: covers => void (calls.handOver = covers),
        send: async (service, plays) => {
          calls.send.push(structuredClone({ service, plays }));
          return send(service, plays);
        },
        limits: service => limits[service],
        recent: async (service, limit) => {
          calls.recent.push({ service, limit });
          return recent(service, limit);
        },
        on: on(services),
      }),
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
      call: async (method, params) => {
        calls.lastfmCalls.push({ method, params });
        return lastfmCall(method, params);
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
    volume: {
      get available() {
        return volume.available;
      },
      get canMute() {
        return volume.canMute;
      },
      get level() {
        return volume.level;
      },
      get muted() {
        return volume.muted;
      },
      setLevel: async level => changeVolume({ level }),
      setMuted: async muted => changeVolume({ muted }),
      on: on(volumes),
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
