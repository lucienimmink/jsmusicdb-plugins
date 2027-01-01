/**
 * The window: a row with the art before the rest while it is low, and with the
 * art above the rest once it is high (HIGH in view.js), or with the visualizer
 * there and smaller art below it. Its buttons and seek
 * bar are those of the app. A narrow or very low window leaves things out.
 */
export const styles = css => css`
  /* with a skin that has frosted glass the bar floats, as in the app: this far
     from the edges of the window */
  .plugin-content {
    --float: 0px;
    --inner: 1rem;
    --corner: 0px;
    @container style(--frosted-glass: 1) {
      --float: 8px;
      --inner: 0.75rem;
      --corner: var(--radius-large);
    }
  }
  .player {
    display: grid;
    grid-template-areas:
      'stage titles controls'
      'stage seek seek';
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-rows: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 0.75rem;
    box-sizing: border-box;
    height: 100%;
    padding: var(--float);
    padding-inline-end: calc(0.75rem + var(--float));
    background: var(--background);
    position: relative;
    isolation: isolate;
  }
  .backdrop {
    position: absolute;
    inset: 0;
    z-index: -2;
  }
  /* the bar behind it all, or under the art or the visualizer in a high window:
     glass, if the skin has it */
  .glass {
    z-index: -1;
    grid-area: 1 / 1 / -1 / -1;
    align-self: stretch;
    margin-inline-end: -0.75rem;
  }
  .stage {
    grid-area: stage;
    position: relative;
    height: calc(100vh - 2 * var(--float));
  }
  /* a button: to the app, as are the titles */
  .art {
    display: block;
    height: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    overflow: hidden;
    border-start-start-radius: var(--corner);
    border-end-start-radius: var(--corner);
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    &:focus-visible {
      outline: 2px solid var(--focus-ring);
      outline-offset: -2px;
    }
  }
  .visualizer {
    display: none;
  }
  .titles {
    grid-area: titles;
    min-width: 0;
    cursor: pointer;
    margin: 0;
    padding-inline-start: 0.25rem;
    > * {
      margin: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    h1 {
      font-size: 1rem;
      font-weight: var(--strong-weight);
      line-height: 1.3;
    }
    p {
      font-size: 0.875rem;
      opacity: var(--dim-opacity);
    }
  }
  .controls {
    grid-area: controls;
    gap: 0.25rem;
    padding: 0;
    .btn,
    .btn.play {
      width: 40px;
      svg {
        width: 20px;
      }
    }
  }
  .extras {
    --menu-button-size: 40px;
    display: inline-flex;
  }
  .seek {
    grid-area: seek;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.625rem;
    padding-block-end: 0.5rem;
    padding-inline-start: 0.25rem;
  }
  /* of the app: in a pill or not, as the skin has it */
  .play-time {
    font-size: 0.8125rem;
  }

  /* too low for the seek bar */
  @media (max-height: 84px) {
    .seek {
      display: none;
    }
  }
  /* too narrow for the art next to the rest */
  @media (max-width: 279px) and (max-height: 219px) {
    .stage {
      display: none;
    }
    .player {
      padding-inline-start: calc(0.5rem + var(--float));
    }
    .glass {
      margin-inline-start: -0.5rem;
    }
  }
  @media (min-height: 220px) {
    .player {
      grid-template-areas: 'stage' 'titles' 'seek' 'controls';
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr) auto auto auto;
      row-gap: 0.5rem;
      padding: 0 calc(var(--inner) + var(--float)) calc(0.75rem + var(--float));
      text-align: center;
    }
    .stage {
      /* of the window: the art in the middle, with the visualizer around it */
      --visualizer-art: min(56vw, 100vh - 10.5rem - 2 * var(--float));
      --visualizer-bottom: 0px;
      display: grid;
      place-items: center;
      height: 100%;
      min-height: 0;
      margin-inline: calc(-1 * (var(--inner) + var(--float)));
      margin-block-end: calc(var(--float) / 2);
    }
    .glass {
      grid-row-start: titles-start;
      /* as much room above what is on it as below */
      margin: -0.75rem calc(-1 * var(--inner));
    }
    .visualizer {
      display: block;
      position: absolute;
      inset: 0;
    }
    .art {
      position: relative;
      width: var(--visualizer-art);
      height: auto;
      border-radius: var(--radius-medium);
      box-shadow: var(--card-shadow);
    }
    .controls {
      position: relative;
      justify-content: center;
      gap: 0.5rem;
      .btn.play {
        width: 48px;
      }
    }
    /* beside the others, which stay in the middle */
    .extras {
      position: absolute;
      inset-inline-end: 0;
      /* no room beside them */
      @media (max-width: 279px) {
        position: static;
      }
    }
    .seek {
      padding: 0;
    }
    /* Smaller album art, as on Now playing: the visualizer has all the room
       above the rest. Without a visualizer the art stays large. */
    @container style(--now-playing-art: small) {
      .player:has(.visualizer > *) {
        grid-template-areas:
          'visualizer visualizer'
          'art titles'
          'seek seek'
          'controls controls';
        --row-gap: 0.5rem;
        grid-template-columns: auto minmax(0, 1fr);
        row-gap: var(--row-gap);
        text-align: start;
        .stage {
          --visualizer-art: 0px;
          display: contents;
        }
        .visualizer {
          grid-area: visualizer;
          align-self: stretch;
          position: relative;
          min-height: 0;
          margin-inline: calc(-1 * (var(--inner) + var(--float)));
          /* as much room above the rest as below it */
          margin-block-end: calc(0.75rem - var(--row-gap));
        }
        .art {
          grid-area: art;
          width: 56px;
          border-radius: var(--radius-small);
        }
        .titles {
          padding: 0;
        }
        /* a wide window: all of it beside the art, as low as it can be */
        @media (min-width: 400px) and (min-aspect-ratio: 5/4) {
          grid-template-areas:
            'visualizer visualizer visualizer'
            'art titles controls'
            'art seek seek';
          grid-template-columns: auto minmax(0, 1fr) auto;
          --row-gap: 0.25rem;
          grid-template-rows: minmax(0, 1fr) auto auto;
          .extras {
            position: static;
          }
          .art {
            width: 72px;
          }
        }
      }
    }
  }
`;
