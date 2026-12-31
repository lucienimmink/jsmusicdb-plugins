/**
 * Radio: starts one from a track's menu, and has ways to go on when a
 * playlist ends. What it plays is picked in pick.js.
 */
import { createPicker } from './pick.js';

const SIZE = 50;

export function activate(host) {
  const picker = createPicker(host);
  host.on('library-refresh', () => picker.forget());

  host.trackActions.define('start', {
    async run(track) {
      host.notify(`Starting a radio from ${track.title}…`);
      const found = await picker.similar([track], SIZE - 1);
      if (!found.length) {
        host.notify(`Nothing in your collection goes with ${track.title}`);
        return;
      }
      await host.player.playTracks([track.id, ...found], {
        name: `Radio: ${track.title}`,
        continueWith: 'similar',
      });
    },
  });

  host.queueProviders.define('similar', {
    title: 'Similar tracks',
    next: async ({ tracks, max }) => ({
      name: 'Similar tracks',
      tracks: await picker.similar(tracks, max),
    }),
  });
  host.queueProviders.define('decade', {
    title: 'The same decade',
    async next({ tracks, max }) {
      const { decade, ids } = await picker.sameDecade(tracks, max);
      return { name: `Music from the ${decade}s`, tracks: ids };
    },
  });
}
