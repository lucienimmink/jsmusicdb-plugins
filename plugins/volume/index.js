/**
 * Volume: a slider on Now playing, over host.volume. Where the volume cannot
 * be changed, such as on a TV that leaves it to its own remote, its button
 * is not there.
 */
import { defineSlider } from './slider.js';

const KEPT = 'volume';
/** A slider moves much; storage gets where it ends, in ms. */
const KEEP_AFTER = 300;

export async function activate(host) {
  const { volume, player, storage, signal } = host;

  const show = () =>
    host.nowPlayingOverlays.setHidden('volume', !volume.available);
  volume.on('change', show);
  show();

  // the app starts at full volume here: back to where it was. Not while
  // another device plays, as that would be set instead
  let kept = await storage.get(KEPT);
  const restore = () => {
    if (player.target || kept === undefined) return;
    const level = kept;
    kept = undefined;
    void volume.setLevel(level);
  };
  player.on('target-change', restore);
  restore();

  let keeping;
  volume.on('change', ({ level }) => {
    if (player.target || kept !== undefined) return;
    clearTimeout(keeping);
    keeping = setTimeout(() => void storage.set(KEPT, level), KEEP_AFTER);
  });
  signal.addEventListener('abort', () => clearTimeout(keeping));

  const element = defineSlider(host);
  host.nowPlayingOverlays.define(
    'volume',
    container => {
      const slider = document.createElement(element);
      // only as large as it is, with the art in sight
      slider.dataset.message = '';
      container.replaceChildren(slider);
    },
    { onTop: true },
  );
}
