/**
 * Recently listened: a home panel with the last listens of a linked account,
 * and what plays now on top. With more accounts linked, buttons choose which.
 * What it reads is in feed.js, and how it looks in panel.js. See README.md.
 */
import { createFeed } from './feed.js';
import { renderPanel } from './panel.js';

export function activate(host) {
  const feed = createFeed(host);

  const follow = () =>
    host.homePanels.setHidden('recent', !host.accounts.linked.length);
  follow();
  host.on('account-change', follow);

  host.homePanels.define('recent', (container, signal) =>
    renderPanel(host, feed, container, signal),
  );
}
