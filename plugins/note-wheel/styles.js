/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* Half of the wheel on either side of the art; with small art they are one
     wheel. It is as high as the page, so the frosted glass of the controls is
     over the notes at the bottom. The app says how wide the art is. */
  .wheel {
    display: grid;
    grid-template-columns: auto auto;
    place-content: center;
    column-gap: calc(var(--visualizer-art) + min(var(--visualizer-art), 2rem));
    height: 100%;
  }
  svg {
    width: max(
      min((100cqw - var(--visualizer-art)) / 2 - 1rem, 50cqh - 0.5rem),
      0px
    );
    font-size: 13px;
    font-weight: 600;
    text-anchor: middle;
  }
  path {
    fill: var(--primary);
    fill-opacity: calc(0.12 + 0.88 * var(--level, 0));
    stroke: var(--background);
    stroke-width: 1.5;
  }
  text {
    fill: var(--text-color);
    stroke: var(--background);
    stroke-width: 3;
    paint-order: stroke;
    opacity: calc(0.5 + 0.5 * var(--level, 0));
  }
`;
