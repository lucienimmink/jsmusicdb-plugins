/**
 * Webhook scrobbler: no UI of its own, only playback events and settings.
 * Each scrobble, and with "Now playing" on each track that starts, is
 * POSTed as JSON to the URL in its settings. See README.md.
 */
export function activate(host) {
  const send = async (event, body) => {
    const url = host.settings.get('url')?.trim();
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, ...body }),
        signal: host.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (host.signal.aborted) return;
      console.warn(`Webhook scrobbler: ${event} not sent`, error);
    }
  };

  host.player.on('scrobble', ({ track, loved, listenedAt }) =>
    send('scrobble', { track, loved, listenedAt }),
  );
  host.player.on('track-change', ({ track }) => {
    if (host.settings.get('nowPlaying')) send('now-playing', { track });
  });
}
