/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* all of the page, also behind the frosted glass of the controls */
  canvas {
    display: block;
    width: 100%;
    /* over .art, which is in the flow */
    position: absolute;
    inset: 0;
    height: 100%;
    /* the colour of the rings */
    color: var(--primary);
  }
  /* not seen: as wide as the art, and as high as the page above the controls,
     for view.js to measure */
  .art {
    width: var(--visualizer-art);
    height: calc(100cqh - var(--visualizer-bottom));
  }
`;
