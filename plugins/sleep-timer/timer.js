/** Stops the music at a time, or at the end of the playing track. */

/** How long the music fades, in ms, and how often the volume changes. */
export const FADE = 20_000;
const STEP = 500;
/** So long before its end a track is paused: the next one never starts. */
const BEFORE_END = 0.3;

export function createTimer(host) {
  const { player, volume } = host;
  /** `end` is a time in ms, or 'track'. */
  let state;
  let waiting;
  let fading;

  /** Ends the fade, with the volume as it was. */
  const stopFade = async () => {
    if (!fading) return;
    const { level, ticking } = fading;
    fading = undefined;
    clearInterval(ticking);
    if (volume.available) await volume.setLevel(level).catch(() => {});
  };
  const clear = () => {
    clearTimeout(waiting);
    state = undefined;
    return stopFade();
  };
  const stop = async () => {
    clearTimeout(waiting);
    state = undefined;
    player.pause();
    await stopFade();
  };

  const fade = until => {
    const canFade =
      host.settings.get('fade') &&
      volume.available &&
      volume.level !== undefined &&
      player.state === 'playing';
    if (!canFade || fading) return;
    const { level } = volume;
    const ticking = setInterval(() => {
      const part = Math.max(0, Math.min(1, (until - Date.now()) / FADE));
      volume.setLevel(level * part).catch(() => {});
    }, STEP);
    fading = { level, ticking };
  };

  const waitForTime = () => {
    const rest = state.end - Date.now();
    clearTimeout(waiting);
    waiting = setTimeout(
      () => {
        if (state.end - Date.now() > FADE) {
          waitForTime();
          return;
        }
        fade(state.end);
        waiting = setTimeout(stop, Math.max(0, state.end - Date.now()));
      },
      Math.max(0, rest - FADE),
    );
  };

  const signal = host.signal;
  player.on(
    'progress',
    ({ position, duration }) => {
      if (state?.end !== 'track' || !(duration > 0)) return;
      const rest = duration - position;
      clearTimeout(waiting);
      if (rest < 2) {
        waiting = setTimeout(stop, Math.max(0, rest - BEFORE_END) * 1000);
      }
      if (rest * 1000 < FADE) fade(Date.now() + rest * 1000);
      // moved back in the track
      else void stopFade();
    },
    { signal },
  );
  player.on(
    'track-change',
    () => {
      if (state?.end !== 'track') return;
      clearTimeout(waiting);
      void stopFade();
    },
    { signal },
  );
  // another device has a volume of its own
  player.on('target-change', () => void stopFade(), { signal });
  signal.addEventListener('abort', () => void clear(), { once: true });

  return {
    state: () => state,
    clear,
    set(end) {
      void clear();
      state = { end };
      if (end !== 'track') waitForTime();
    },
  };
}
