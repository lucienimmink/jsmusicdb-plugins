/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* A reel on either side, as high as the page: the frosted glass of the
     controls is over their lower part, and large art over their inner side. */
  .deck {
    --tape: #6b4a35;
    --metal: #c9ccd1;
    --metal-dark: #74787f;
    --size: min(50cqw - 1rem, (100cqh - 1rem) / 1.06);
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-content: center;
    height: 100%;
  }
  svg {
    width: var(--size);
    overflow: visible;
  }
  .take-up {
    scale: -1 1;
  }
  /* the tape between the reels, at the height it has in the drawings */
  .between {
    align-self: end;
    height: calc(var(--size) * 0.015);
    margin-bottom: calc(var(--size) * 0.0275);
    background: var(--tape);
  }
  .tape {
    fill: none;
    stroke: var(--tape);
    stroke-width: 3;
  }
  .pack {
    fill: var(--tape);
    stroke: rgb(0 0 0 / 0.35);
  }
  .rim {
    fill: rgb(255 255 255 / 0.12);
    stroke: var(--metal);
    stroke-width: 6;
  }
  .spoke,
  .hub {
    fill: var(--metal);
  }
  .hub {
    stroke: var(--metal-dark);
  }
  .slot {
    stroke: var(--metal-dark);
    stroke-width: 5;
    stroke-linecap: round;
  }
  .spindle {
    fill: var(--primary);
  }
  .guide {
    fill: var(--metal);
    stroke: var(--metal-dark);
  }
`;
