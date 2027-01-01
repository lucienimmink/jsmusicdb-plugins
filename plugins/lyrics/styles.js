export const viewStyles = css => css`
  :host {
    display: block;
    height: 100%;
    /* the app draws the panel; this is for the focus ring in it */
    border-radius: inherit;
    container-type: size;
    /* the app's frosted glass lets much of the art through: too much for the
       dimmed lines, so this layer covers most of it */
    background: color-mix(in srgb, var(--background2) 80%, transparent);
  }
  :host([data-message]) {
    background: none;
    height: auto;
    container-type: normal;
  }
  .scroller {
    position: relative;
    border-radius: inherit;
    box-sizing: border-box;
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    padding-inline: 1.5rem;
    /* smaller in a low window, such as the mini player */
    font-size: min(var(--lyrics-size, 24px), max(14px, 9cqh));
    line-height: 1.4;
    text-align: center;
    &:focus-visible {
      outline: 2px solid var(--focus-ring);
      outline-offset: -2px;
    }
    @media (prefers-reduced-motion: no-preference) {
      scroll-behavior: smooth;
    }
  }
  .plain {
    margin: 0 auto;
    padding-block: 2rem;
    max-inline-size: 40ch;
    white-space: pre-line;
  }
  /* room for the first and the last line to be in the middle */
  .lines {
    list-style: none;
    margin: 0 auto;
    padding: 45cqh 0;
    max-inline-size: 40ch;
  }
  .line {
    opacity: 0.4;
    scale: var(--far, 0.75);
    transition:
      opacity var(--move, 0.2s) ease-in-out,
      scale var(--move, 0.2s) ease-in-out;
    &:has(~ [aria-current]) {
      opacity: 0.25;
    }
    /* a fish eye: the nearer to the current line, the larger, in even steps
       from --far, the smallest text size over the text size, up to 1 */
    &:has(+ .line + [aria-current]),
    [aria-current] + .line + & {
      scale: calc(var(--far, 0.75) + (1 - var(--far, 0.75)) / 3);
    }
    &:has(+ [aria-current]),
    [aria-current] + & {
      scale: calc(var(--far, 0.75) + (1 - var(--far, 0.75)) * 2 / 3);
    }
    &[aria-current] {
      opacity: 1;
      scale: 1.06;
    }
    &:hover,
    &:focus-within {
      opacity: 1;
    }
    @media (prefers-reduced-motion: reduce) {
      transition: none;
      scale: none;
    }
  }
  .line button {
    display: block;
    width: 100%;
    margin: 0;
    padding: 0.3em 0.5em;
    border: 0;
    border-radius: var(--radius-small);
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 700;
    white-space: pre-line;
    overflow-wrap: break-word;
    cursor: pointer;
    &:hover {
      background: var(--hover-bg);
    }
    &:focus-visible {
      outline: 2px solid var(--focus-ring);
    }
  }
  /* a pause: three dots that fill one by one until the next line */
  .dots {
    display: inline-flex;
    gap: 0.4em;
    vertical-align: middle;
    i {
      width: 0.4em;
      aspect-ratio: 1;
      border-radius: 50%;
      background: currentColor;
      opacity: 0.3;
    }
  }
  [aria-current] .dots i {
    animation: fill calc(var(--gap) / 3) linear both;
    animation-delay: calc(var(--gap) / 3 * var(--dot) - var(--elapsed, 0s));
    .paused & {
      animation-play-state: paused;
    }
  }
  @keyframes fill {
    to {
      opacity: 1;
    }
  }
  .message {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem 1rem;
    margin: 0;
  }
  /* between two tracks the panel stays, and the text in it waits a moment for
     an answer that is mostly there at once */
  :host(:not([data-message])) .message {
    height: 100%;
    animation: appear 0.2s 0.6s both;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
`;
