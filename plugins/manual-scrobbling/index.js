/**
 * Manual scrobbling: holds scrobbles back from the services you choose, keeps
 * them on this device and sends them when you want, from its page in the app's Plugins view. See README.md.
 */
import { createStore, isLinked, SERVICES } from './store.js';

export async function activate(host) {
  const store = createStore(host);
  await store.load();

  // the switches are for linked accounts
  const followAccounts = () => {
    for (const service of SERVICES) {
      host.settings.setUnavailable(
        service,
        isLinked(host, service) ? undefined : 'Link the account first',
      );
    }
  };
  followAccounts();
  host.on('account-change', followAccounts);

  host.scrobbling.holdBack({
    services: () =>
      SERVICES.filter(
        service => isLinked(host, service) && host.settings.get(service),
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
