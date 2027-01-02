/**
 * Pano Scrobbler: on a device where it runs, it hears what the app plays and
 * scrobbles that itself. The app then leaves the services that are set up in
 * it alone. What plays on another device is still up to the app, as Pano
 * Scrobbler does not hear that. See README.md.
 */

/** The services both can scrobble to: the settings have a switch for each. */
const SERVICES = ['lastfm', 'listenbrainz', 'librefm', 'tealfm', 'pleroma'];

export function activate(host) {
  const { settings, accounts } = host;

  // only the switches that do something show
  const follow = () => {
    for (const service of SERVICES) {
      settings.setHidden(
        service,
        !settings.get('here') || !accounts.linked.includes(service),
      );
    }
  };
  follow();
  settings.on('change', follow);
  host.on('account-change', follow);

  host.scrobbling.handOver(services =>
    settings.get('here')
      ? services.filter(
          service => SERVICES.includes(service) && settings.get(service),
        )
      : [],
  );
}
