const NAME = 'volume-slider';

/** A mute button, the slider and its value; and which device it is for. */
export function defineSlider(host) {
  // turned off and on again: the first host is gone
  if (customElements.get(NAME)) {
    customElements.get(NAME).host = host;
    return NAME;
  }
  const { LitElement, html, css, svg, nothing } = host.lit;

  const icon = muted =>
    html`<svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M2 6v4h2.5L8 13V3L4.5 6z" fill="currentColor" />
      ${
        muted
          ? svg`<path d="m10.5 6 4 4m0-4-4 4" />`
          : svg`<path d="M10.5 6a3 3 0 0 1 0 4M12.5 4a6 6 0 0 1 0 8" />`
      }
    </svg>`;

  class VolumeSlider extends LitElement {
    static host = host;
    static styles = [
      host.styles.forms,
      host.styles.buttons,
      css`
        :host {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) 3rem;
          align-items: center;
          gap: 0.25rem 0.75rem;
          width: min(22rem, 70vw);
        }
        input[type='range'] {
          /* as fine as the seek bar it stands above: a skin can have that
             finer than its other sliders. As easy to touch, with its padding */
          --slider-track: var(--seek-track, inherit);
          --slider-thumb-width: var(--seek-thumb-width, inherit);
          --slider-thumb-height: var(--seek-thumb-height, inherit);
          grid-column: 2;
          box-sizing: content-box;
          width: 100%;
          margin: 0;
          padding: 0.5rem 0;
        }
        .btn svg {
          display: block;
          width: 20px;
          height: 20px;
        }
        input[type='range'] + output {
          margin: 0;
          font-variant-numeric: tabular-nums;
        }
        .muted {
          opacity: var(--dim-opacity);
        }
        .target {
          grid-column: 1 / -1;
          margin: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      `,
    ];

    connectedCallback() {
      super.connectedCallback();
      this.listening = new AbortController();
      const { signal } = this.listening;
      const { volume, player } = this.constructor.host;
      const update = () => this.requestUpdate();
      volume.on('change', update, { signal });
      player.on('target-change', update, { signal });
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this.listening?.abort();
    }

    async change(run) {
      try {
        await run(this.constructor.host.volume);
      } catch {
        this.constructor.host.notify('The volume could not be changed');
      }
    }

    slide(event) {
      const level = event.target.valueAsNumber / 100;
      void this.change(async volume => {
        const { muted, canMute } = volume;
        await volume.setLevel(level);
        // who turns it up wants to hear it
        if (muted && canMute && level > 0) await volume.setMuted(false);
      });
    }

    render() {
      const { volume, player } = this.constructor.host;
      const { level, muted, canMute } = volume;
      const percent = level === undefined ? undefined : Math.round(level * 100);
      const label = muted ? 'Unmute' : 'Mute';
      return html`
        ${
          canMute
            ? html`<button
                class="btn btn-secondary"
                aria-label=${label}
                title=${label}
                @click=${() => this.change(volume => volume.setMuted(!muted))}
              >
                ${icon(muted)}
              </button>`
            : nothing
        }
        <input
          type="range"
          min="0"
          max="100"
          aria-label="Volume"
          aria-valuetext=${
            percent === undefined
              ? 'Unknown'
              : `${percent}%${muted ? ', muted' : ''}`
          }
          class=${muted ? 'muted' : ''}
          .value=${String(percent ?? 0)}
          @input=${this.slide}
        />
        <output class=${muted ? 'muted' : ''}
          >${percent === undefined ? '–' : `${percent}%`}</output
        >
        ${
          player.target
            ? html`<p class="target">${player.target.name}</p>`
            : nothing
        }
      `;
    }
  }
  customElements.define(NAME, VolumeSlider);
  return NAME;
}
