/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* all of the page, also behind the frosted glass of the controls */
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    /* the colour of the lines */
    color: var(--text-color);
  }
  /* not seen: as wide as the art, for view.js to measure */
  .art {
    width: var(--visualizer-art);
  }
`;
