/** One playlist on the playlists page: it is read each time it is chosen. */

/** Its tracks in the collection, each once, with the plays of all its names. */
export async function owned(host, songs) {
  const found = await host.library.match(
    songs.map(({ artist, track }) => ({ artist, track })),
  );
  const plays = {};
  found.forEach((track, i) => {
    if (track) plays[track.id] = (plays[track.id] ?? 0) + (songs[i].plays ?? 0);
  });
  return { ids: Object.keys(plays), plays };
}

/**
 * Defines the source `id` of the plugin, and the queue provider with the same
 * id, which plays the playlist anew once it ends. `read(max)` resolves with
 * its name and songs: { artist, track, plays }.
 */
export function definePlaylist(host, id, { title, empty, read }) {
  const make = async max => {
    const { name, songs } = await read(max);
    const { ids, plays } = await owned(host, songs);
    return {
      of: songs.length,
      playlist: {
        name,
        tracks: ids,
        ...(songs.some(song => song.plays) && { plays }),
      },
    };
  };

  host.queueProviders.define(id, {
    title,
    next: async ({ max }) => (await make(max)).playlist,
  });

  host.playlistSources.define(id, async (container, source) => {
    const { html, render, nothing } = host.lit;
    const draw = (text, button) =>
      render(
        html`<div class="boxed-list">
          <div class="row">
            <span class="row-text" role="status">
              <span class="row-title">${text}</span>
            </span>
            ${
              button
                ? html`<button class="btn btn-secondary" @click=${show}>
                    ${button}
                  </button>`
                : nothing
            }
          </div>
        </div>`,
        container,
      );
    const show = async () => {
      draw('Reading your playlist…');
      let made;
      try {
        made = await make(source.max);
      } catch (error) {
        console.error(`Unable to read ${title}:`, error);
        if (!source.signal.aborted) draw('Could not be read', 'Try again');
        return;
      }
      if (source.signal.aborted) return;
      const { of, playlist } = made;
      const number = value => value.toLocaleString(host.language);
      draw(
        of
          ? `${number(playlist.tracks.length)} of ${number(of)} tracks are in your collection`
          : empty,
        'Refresh',
      );
      await source.show({ ...playlist, continueWith: id });
    };
    await show();
  });
}

/** Shows the entries only while the account is linked. */
export function followAccount(host, service, ids) {
  const follow = () => {
    for (const id of ids) {
      host.playlistSources.setHidden(
        id,
        !host.accounts.linked.includes(service),
      );
    }
  };
  follow();
  host.on('account-change', follow);
}
