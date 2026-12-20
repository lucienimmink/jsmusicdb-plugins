/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* the colours of the curtains: the app's own and its neighbours, always
     bright enough to glow */
  .aurora {
    height: 100%;
  }
  .bass {
    color: oklch(from var(--primary) clamp(0.6, l, 0.8) max(c, 0.13) h);
  }
  .middle {
    color: oklch(
      from var(--primary) clamp(0.6, l, 0.8) max(c, 0.13) calc(h + 45)
    );
  }
  .treble {
    color: oklch(
      from var(--primary) clamp(0.6, l, 0.8) max(c, 0.13) calc(h + 100)
    );
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
`;
