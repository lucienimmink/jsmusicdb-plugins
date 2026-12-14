/**
 * Manual scrobbling: holds Last.fm scrobbles, ListenBrainz listens or both
 * back, keeps them on this device and sends them when you choose, from its
 * page in Preferences › Plugins. See README.md.
 */
import { createStore, NAMES, SERVICES } from './store.js';

export async function activate(host) {
  const store = createStore(host);
  await store.load();

  // only switches for linked accounts show
  const followAccounts = () => {
    for (const service of SERVICES) {
      host.settings.setHidden(service, !host.accounts[service]);
    }
  };
  followAccounts();
  host.on('account-change', () => {
    followAccounts();
    subtitle();
  });

  host.scrobbling.holdBack({
    services: () =>
      SERVICES.filter(
        service => host.accounts[service] && host.settings.get(service),
      ),
    hold: (scrobble, services) => store.add(scrobble, services),
  });

  const subtitle = () => {
    const counts = store.counts();
    const parts = SERVICES.filter(service => counts[service]).map(
      service => `${counts[service]} for ${NAMES[service]}`,
    );
    const linked = SERVICES.some(service => host.accounts[service]);
    host.settingsPages.setSubtitle(
      'saved',
      parts.length
        ? parts.join(', ')
        : linked
          ? 'Nothing saved'
          : 'Link Last.fm or ListenBrainz in Accounts first',
    );
  };
  host.settingsPages.define('saved', {
    element: 'manual-scrobbling-saved',
    load: async () => (await import('./page.js')).define(host, store),
  });
  store.on('change', subtitle, { signal: host.signal });
  subtitle();

  // the list the app kept until 4.5.1, once
  store.importLegacy().then(
    count => {
      if (count) {
        host.notify(`Manual scrobbling took over ${count} saved scrobbles`);
      }
    },
    error => console.warn('Manual scrobbling: no old list taken over', error),
  );
}
