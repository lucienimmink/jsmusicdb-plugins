import { NOTES } from './notes.js';

const INNER = 42;
const OUTER = 97;

const point = (degrees, radius) => {
  const angle = (degrees * Math.PI) / 180;
  const x = radius * Math.sin(angle);
  const y = -radius * Math.cos(angle);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
};

/**
 * Half of the wheel, as a template of the app's Lit: six notes, clockwise
 * from the top for the right half and from the bottom for the left one.
 * view.js sets the --level of each .note.
 */
export const half = ({ html, svg }, side) => {
  const first = side === 'right' ? 0 : 6;
  return html`<svg
    class=${side}
    viewBox="${side === 'right' ? 0 : -100} -100 100 200"
  >
    ${NOTES.slice(first, first + 6).map((note, i) => {
      const from = (first + i) * 30;
      const [x, y] = point(from + 15, 74).split(' ');
      return svg`<g class="note">
        <path
          d="M${point(from, INNER)}L${point(from, OUTER)}A${OUTER} ${OUTER} 0 0 1 ${point(from + 30, OUTER)}L${point(from + 30, INNER)}A${INNER} ${INNER} 0 0 0 ${point(from, INNER)}z"
        />
        <text x=${x} y=${y} dy="0.35em">${note}</text>
      </g>`;
    })}
  </svg>`;
};
