import { FULL } from './tape.js';

/** The tape leaves a reel for this guide, in the corner of the drawing. */
export const GUIDE = { x: -88, y: 98 };

const RIM = FULL + 8;

/**
 * A reel about (0, 0), as a template of the app's Lit, with its tape going
 * down on the left and on to the right. The other reel is its mirror image.
 * view.js sets the size of the .pack, the .lead and how far .turning turned.
 */
export const reel = ({ html, svg }, side) => html`
  <svg class=${side} viewBox="-100 -100 200 212">
    <path class="tape" d="M${GUIDE.x} 105H100" />
    <line class="tape lead" x2=${GUIDE.x - 7} y2=${GUIDE.y} />
    <circle class="pack" />
    <g class="turning">
      <circle class="rim" r=${RIM} />
      ${[0, 120, 240].map(
        turn =>
          svg`<path
            class="spoke"
            transform="rotate(${turn})"
            d="M-13 -20L-19 -${RIM - 3}A${RIM - 3} ${RIM - 3} 0 0 1 19 -${RIM - 3}L13 -20z"
          />`,
      )}
      <circle class="hub" r="25" />
      ${[0, 120, 240].map(
        turn =>
          svg`<path
            class="slot"
            transform="rotate(${turn})"
            d="M0 -8V-17"
          />`,
      )}
      <circle class="spindle" r="7" />
    </g>
    <circle class="guide" cx=${GUIDE.x} cy=${GUIDE.y} r="7" />
  </svg>
`;
