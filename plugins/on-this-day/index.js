/**
 * On this day: a home panel with the album you played most on this day in
 * earlier years. The days are read in days.js.
 */
import { createDays } from './days.js';

const SHOWN = 5;
/** The rows look the same with and without a link. */
const LINK = 'color: inherit; text-decoration: none';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export function activate(host) {
  const days = createDays(host);
  const { html, render } = host.lit;

  const follow = () =>
    host.homePanels.setHidden(
      'today',
      !['lastfm', 'listenbrainz'].some(id => host.accounts.linked.includes(id)),
    );
  follow();
  host.on('account-change', follow);

  host.homePanels.define('today', async (container, signal) => {
    const row = ({ years, scrobbles, top }) => {
      const text = html`<album-art
          artist=${top.artist}
          album=${top.album}
          dimension="48"
          static
          style="flex: none; width: 48px; height: 48px"
        ></album-art>
        <span class="row-text">
          <span class="row-title">${top.album}</span>
          <span class="row-subtitle"
            >${top.artist} · ${plural(years, 'year', 'years')} ago ·
            ${plural(scrobbles, 'track', 'tracks')} that day</span
          >
        </span>`;
      return top.path
        ? html`<li>
            <a class="row" style=${LINK} href=${top.path}>${text}</a>
          </li>`
        : html`<li class="row">${text}</li>`;
    };
    let found;
    try {
      found = await days.read(new Date());
    } catch (error) {
      console.error('Unable to read this day in earlier years:', error);
      return;
    }
    if (signal.aborted || !found.length) return;
    render(
      html`<ul class="boxed-list">
        ${found.slice(0, SHOWN).map(row)}
      </ul>`,
      container,
    );
  });
}
