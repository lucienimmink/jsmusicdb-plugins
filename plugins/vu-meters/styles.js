/** The visualizer's stylesheet, made with the app's own `css` (host.lit). */
export const styles = css => css`
  /* A meter on either side of the art, above the controls; with small art,
     next to each other. The app says how much room both take. */
  .meters {
    --height: calc(100cqh - var(--visualizer-bottom));
    display: grid;
    grid-template-columns: auto auto;
    place-content: center;
    column-gap: calc(var(--visualizer-art) + 2rem);
    height: var(--height);
  }
  svg {
    width: max(
      min(
        (100cqw - var(--visualizer-art)) / 2 - 2.5rem,
        (var(--height) - 4rem) * 5 / 3,
        40rem
      ),
      0px
    );
    border-radius: 6% / 10%;
    box-shadow: var(--card-shadow);
    text-anchor: middle;
    font-weight: 600;
  }
  circle {
    fill: none;
  }

  /* --level and --peak go from 0 to 1, the end of the scale; a little more
     is against the stop */
  .modern {
    --sweep: 180;
    /* where 0 VU is on the scale */
    --zero: 0.708;
    .face {
      fill: var(--background3);
    }
    .track,
    .level {
      stroke: var(--primary);
      stroke-width: 12;
      &.over {
        stroke: var(--vu-over, #e01b24);
      }
    }
    .track {
      opacity: 0.2;
    }
    .level {
      --part: min(var(--level, 0), var(--zero));
      stroke-dasharray: calc(var(--part) * var(--sweep) * 1px) 360px;
      &.over {
        --part: max(min(var(--level, 0), 1) - var(--zero), 0);
      }
    }
    .peak {
      stroke: var(--text-color);
      stroke-width: 2;
      transform-origin: 100px 102px;
      rotate: calc((min(var(--peak, 0), 1) - 0.5) * var(--sweep) * 1deg);
    }
    text {
      fill: var(--text-color);
    }
    .mark {
      font-size: 8px;
      opacity: 0.7;
      &.over {
        fill: var(--vu-over, #e01b24);
        opacity: 1;
      }
    }
    .channel {
      font-size: 26px;
    }
    .unit {
      font-size: 8px;
      opacity: 0.7;
    }
  }

  .classic {
    --vu-face: #f3e5c0;
    --vu-ink: #2b2620;
    --vu-over: #c01c28;
    svg {
      border-radius: 4% / 6.67%;
    }
    .face {
      fill: var(--vu-face);
    }
    .scale {
      stroke: var(--vu-ink);
      stroke-width: 1.5;
      &.over {
        stroke: var(--vu-over);
        stroke-width: 4;
      }
    }
    text {
      fill: var(--vu-ink);
    }
    .mark {
      font-size: 8px;
      line {
        stroke: var(--vu-ink);
      }
      &.over {
        line {
          stroke: var(--vu-over);
        }
        text {
          fill: var(--vu-over);
        }
      }
    }
    .unit {
      font-size: 16px;
    }
    .channel {
      font-size: 10px;
    }
    .needle {
      stroke: var(--vu-ink);
      stroke-width: 1.2;
      transform-origin: 100px 125px;
      rotate: calc((var(--level, 0) - 0.5) * 90deg);
    }
    .pivot {
      fill: var(--vu-ink);
    }
  }
`;
