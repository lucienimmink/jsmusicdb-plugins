/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  div {
    height: 100%;
    /* the colour of the bars */
    color: var(--primary);
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  /* a dark panel behind the LEDs, in light mode too */
  .leds {
    background: rgb(0 0 0 / 0.85);
  }
  /* LEDs, coloured by their height: whole bars are drawn, up to a multiple of
     --led-size + --led-gap (in px), and the mask cuts them up */
  .leds canvas {
    --led-low: lime;
    --led-mid: yellow;
    --led-high: red;
    --led-unlit: rgb(127 127 127 / 0.13);
    --led-size: 8px;
    --led-gap: 4px;
    --band: calc(100% / var(--bands, 40));
    --bar: calc(var(--band) * var(--bar-width, 1));
    background: repeating-linear-gradient(
      to right,
      var(--led-unlit) 0 var(--bar),
      transparent var(--bar) var(--band)
    );
    mask: repeating-linear-gradient(
      to top,
      black 0 var(--led-size),
      transparent var(--led-size) calc(var(--led-size) + var(--led-gap))
    );
  }
  /* A channel on either side of the art, above the controls; with small art
     they meet in the middle. The app says how much room both take. */
  .spectrogram {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: var(--visualizer-art);
    height: calc(100cqh - var(--visualizer-bottom));
    canvas {
      min-width: 0;
      /* the oldest sound fades away */
      mask: linear-gradient(to right, black 40%, transparent);
    }
    .left {
      scale: -1 1;
    }
  }
`;
