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
} = {}) {
  const stored = new Map();
  const calls = { lastfm: [], musicbrainz: [] };
  const controller = new AbortController();
  return {
    calls,
    stored,
    signal: controller.signal,
    language,
    settings: {
      get: key => settings[key],
      on() {},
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
    },
    musicbrainz: {
      get: async (path, params) => {
        calls.musicbrainz.push({ path, params });
        return musicbrainz(path, params);
      },
    },
    // the tests check what the plugin keeps, not the app's sanitizer
    sanitize: html => html,
    notify() {},
  };
}
