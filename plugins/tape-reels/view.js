import { GUIDE, reel } from './reels.js';
import { styles } from './styles.js';
import { reelsAt, touches } from './tape.js';

/** Plays the track from tape in `container`. */
export function show(host, container, visualizer) {
  const { lit, player } = host;
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = [styles(lit.css).styleSheet];
  lit.render(
    lit.html`<div class="deck">
      ${reel(lit, 'supply')}
      <div class="between"></div>
      ${reel(lit, 'take-up')}
    </div>`,
    root,
  );
  const parts = side => {
    const find = name => root.querySelector(`.${side} .${name}`);
    return { pack: find('pack'), lead: find('lead'), turning: find('turning') };
  };
  const supply = parts('supply');
  const takeUp = parts('take-up');

  const wind = ({ pack, lead, turning }, { radius }, degrees) => {
    pack.setAttribute('r', radius.toFixed(2));
    // round the outside of the guide
    const { x, y } = touches(GUIDE.x - 7, GUIDE.y, radius);
    lead.setAttribute('x1', x.toFixed(2));
    lead.setAttribute('y1', y.toFixed(2));
    turning.setAttribute('transform', `rotate(${(degrees % 360).toFixed(2)})`);
  };
  const draw = () => {
    const duration = player.currentTrack()?.duration ?? 0;
    const reels = reelsAt(player.currentTime(), duration);
    // both turn anticlockwise, but the take-up reel is drawn in a mirror
    wind(supply, reels.supply, -reels.supply.turned);
    wind(takeUp, reels.takeUp, reels.takeUp.turned);
    return player.state === 'playing';
  };

  visualizer.animate({ draw });
  // there are no frames while paused
  const { signal } = visualizer;
  player.on('seek', draw, { signal });
  player.on('track-change', draw, { signal });
}
