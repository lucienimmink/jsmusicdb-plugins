import { vuPosition } from './levels.js';

/**
 * Dials of 200 by 120, with their scale on a circle about (100, cy) that
 * covers `sweep` degrees, about the middle of the dial.
 */
const MODERN = { cy: 102, r: 82, sweep: 180 };
const CLASSIC = { cy: 125, r: 84, sweep: 90 };

const MODERN_MARKS = [-20, -10, -5, 0, 3];
const CLASSIC_MARKS = [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3];

/** Where a level in VU is on the dial, in degrees from the top. */
const angle = ({ sweep }, vu) => (vuPosition(vu) - 0.5) * sweep;

/**
 * The meters, as templates of the app's Lit. Their `.reading` gets --level
 * and --peak (view.js), and the CSS moves what is in it (styles.js).
 */
export const dials = ({ html, svg }) => {
  /* With 360 as its length the arc is in degrees, which start at three
     o'clock; the CSS may set another length. */
  const arc = ({ cy, r }, className, from, to) =>
    svg`<circle
      class=${className}
      cx="100"
      cy=${cy}
      r=${r}
      pathLength="360"
      stroke-dasharray="${to - from} 360"
      transform="rotate(${from - 90} 100 ${cy})"
    />`;

  const modern = channel => {
    const { cy, r, sweep } = MODERN;
    const end = sweep / 2;
    const zero = angle(MODERN, 0);
    return html`<svg viewBox="0 0 200 120">
      <rect class="face" width="200" height="120" rx="12" />
      ${arc(MODERN, 'track', -end, zero)}
      ${arc(MODERN, 'track over', zero, end)}
      <g class="reading">
        ${arc(MODERN, 'level over', zero, end)}
        ${arc(MODERN, 'level', -end, end)}
        <line
          class="peak"
          x1="100"
          x2="100"
          y1=${cy - r - 6}
          y2=${cy - r + 6}
        />
      </g>
      ${MODERN_MARKS.map(vu => {
        const turn = angle(MODERN, vu);
        return svg`<g transform="rotate(${turn} 100 ${cy})">
          <text
            class=${vu > 0 ? 'mark over' : 'mark'}
            transform="translate(100 41) rotate(${-turn})"
            dy="0.35em"
          >${vu > 0 ? `+${vu}` : vu}</text>
        </g>`;
      })}
      <text class="channel" x="100" y="92">${channel}</text>
      <text class="unit" x="100" y="106">VU</text>
    </svg>`;
  };

  const classic = channel => {
    const { cy, sweep } = CLASSIC;
    const end = sweep / 2;
    const zero = angle(CLASSIC, 0);
    return html`<svg viewBox="0 0 200 120">
      <rect class="face" width="200" height="120" rx="8" />
      ${arc(CLASSIC, 'scale', -end, zero)}
      ${arc(CLASSIC, 'scale over', zero, end)}
      ${CLASSIC_MARKS.map(
        vu =>
          svg`<g
            class=${vu > 0 ? 'mark over' : 'mark'}
            transform="rotate(${angle(CLASSIC, vu)} 100 ${cy})"
          >
            <line x1="100" x2="100" y1="41" y2="34" />
            <text x="100" y="30">${Math.abs(vu)}</text>
          </g>`,
      )}
      <text class="unit" x="100" y="78">VU</text>
      <text class="channel" x="14" y="108">${channel}</text>
      <g class="reading">
        <line class="needle" x1="100" x2="100" y1="117" y2="37" />
      </g>
      <path class="pivot" d="M78 120a22 18 0 0 1 44 0z" />
    </svg>`;
  };

  return { modern, classic };
};
