/**
 * Forgotten albums: a home panel with albums of the collection that you once
 * played a lot and not in the last year. They are found in forgotten.js.
 */
import { createForgotten } from './forgotten.js';

const LINK = 'color: inherit; text-decoration: none';

export function activate(host) {
  const forgotten = createForgotten(host);
  const { html, render } = host.lit;

  const follow = () =>
    host.homePanels.setHidden(
      'forgotten',
      !['lastfm', 'listenbrainz'].some(id => host.accounts.linked.includes(id)),
    );
  follow();
  host.on('account-change', follow);

  host.homePanels.define('forgotten', async (container, signal) => {
    const draw = async () => {
      let albums;
      try {
        albums = await forgotten.today(new Date(), {
          count: host.settings.get('count'),
          plays: host.settings.get('plays'),
        });
      } catch (error) {
        console.error('Unable to find forgotten albums:', error);
        return;
      }
      if (signal.aborted) return;
      render(
        albums.length
          ? html`<ul class="boxed-list">
              ${albums.map(
                ({ artist, name, path, plays }) =>
                  html`<li>
                    <a class="row" style=${LINK} href=${path}>
                      <album-art
                        artist=${artist}
                        album=${name}
                        dimension="48"
                        static
                        style="flex: none; width: 48px; height: 48px"
                      ></album-art>
                      <span class="row-text">
                        <span class="row-title">${name}</span>
                        <span class="row-subtitle"
                          >${artist} · ${plays.toLocaleString(host.language)}
                          plays, none in the last year</span
                        >
                      </span>
                    </a>
                  </li>`,
              )}
            </ul>`
          : host.lit.nothing,
        container,
      );
    };
    host.settings.on('change', () => void draw(), { signal });
    await draw();
  });
}
