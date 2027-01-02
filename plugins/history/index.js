/**
 * Listening history: a page with what you listened to over a week, a month, a
 * year or all time, and this week on the home page. It keeps no scrobbles of
 * its own: it reads those of Last.fm or ListenBrainz. See README.md.
 */
import { createData } from './data.js';

export function activate(host) {
  const data = createData(host);

  // the source only to choose from when both are linked; the panel needs one
  const follow = () => {
    const [lastfm, listenbrainz] = ['lastfm', 'listenbrainz'].map(id =>
      host.accounts.linked.includes(id),
    );
    host.settings.setUnavailable(
      'source',
      lastfm && listenbrainz
        ? undefined
        : 'Needs both Last.fm and ListenBrainz linked',
    );
    host.settings.setUnavailable(
      'ownNames',
      lastfm ? undefined : 'Needs a linked Last.fm account',
    );
    host.homePanels.setHidden(
      'this-week',
      !host.settings.get('homePanel') || !(lastfm || listenbrainz),
    );
  };
  follow();
  host.on('account-change', follow);
  host.settings.on('change', ({ key }) => key === 'homePanel' && follow());

  host.pages.define('/{:period}?', {
    element: 'history-page',
    load: async () => (await import('./page.js')).define(host, data),
  });

  host.homePanels.define(
    'this-week',
    async (container, signal) => {
      const { renderWeek } = await import('./panel.js');
      if (!signal.aborted) renderWeek(host, data, container, signal);
    },
    {
      link: { path: `/plugins/${host.plugin.id}`, title: 'Listening history' },
    },
  );
}
