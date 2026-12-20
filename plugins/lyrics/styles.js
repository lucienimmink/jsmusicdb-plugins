export const viewStyles = css => css`
  :host {
    display: block;
    height: 100%;
    color: var(--text-color);
    container-type: size;
  }
  /* over the art: dimmed and blurred, so the text reads on any cover */
  .scroller {
    position: relative;
    box-sizing: border-box;
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    padding-inline: 1.5rem;
    font-size: var(--lyrics-size, 24px);
    line-height: 1.4;
    text-align: center;
    background: color-mix(in srgb, var(--background) 72%, transparent);
    backdrop-filter: blur(24px);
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
    opacity: 0.7;
    transition:
      opacity 0.3s,
      scale 0.3s;
    &:has(~ [aria-current]) {
      opacity: 0.55;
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
  /* one line under the art, which stays in sight */
  .message {
    position: absolute;
    inset-inline: 1rem;
    bottom: 1rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.5rem 1rem;
    width: fit-content;
    margin: 0 auto;
    padding: 0.5rem 1rem;
    border-radius: var(--radius-large);
    background: color-mix(in srgb, var(--background) 85%, transparent);
    backdrop-filter: blur(24px);
  }
  /* an answer is mostly there before this would show */
  .loading {
    animation: appear 0.2s 0.6s both;
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
`;
