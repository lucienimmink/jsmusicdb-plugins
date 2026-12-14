/**
 * Manual scrobbling: holds Last.fm scrobbles, ListenBrainz listens or both
 * back, keeps them on this device and sends them when you choose, from its
 * page in the app's Plugins view. See README.md.
 */
import { createStore, SERVICES } from './store.js';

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
  host.on('account-change', followAccounts);

  host.scrobbling.holdBack({
    services: () =>
      SERVICES.filter(
        service => host.accounts[service] && host.settings.get(service),
      ),
    hold: (scrobble, services) => store.add(scrobble, services),
  });

  host.pages.define('/saved', {
    element: 'manual-scrobbling-saved',
    load: async () => (await import('./page.js')).define(host, store),
  });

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
