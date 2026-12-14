/**
 * Biography: a button on the artist page and the album page that opens
 * their story in the app's dialog. The button only shows when there is a
 * story to tell. See README.md for where the text comes from.
 */
import { createLookup } from './lookup.js';

const DAY = 24 * 60 * 60 * 1000;

export function activate(host) {
  const { html, nothing, css } = host.lit;
  const lookup = createLookup(host);
  const styles = [
    css`
      .facts {
        margin: 0 0 1rem;
      }
      .text p {
        margin: 0 0 0.75rem;
      }
      .source {
        margin: 1rem 0 0;
      }
    `.styleSheet,
  ].filter(Boolean);

  const view = (entry, facts) => html`
    ${
      facts?.length
        ? html`<p class="facts small muted">${facts.join(' · ')}</p>`
        : nothing
    }
    <div class="text" lang=${entry.text?.lang ?? nothing}></div>
    ${
      entry.text
        ? html`<p class="source small muted">
            Text from
            ${
              entry.text.url
                ? html`<a
                    href=${entry.text.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    >${entry.text.source}</a
                  >`
                : entry.text.source
            },
            licensed under
            <a
              href="https://creativecommons.org/licenses/by-sa/4.0/"
              target="_blank"
              rel="noopener noreferrer"
              >CC BY-SA</a
            >.
          </p>`
        : nothing
    }
  `;

  /** Renders an entry; the text is sanitized HTML, set as such. */
  const show = (container, entry, facts) => {
    host.lit.render(view(entry, facts), container);
    const text = container.querySelector('.text');
    if (text) text.innerHTML = entry.text?.html ?? '';
  };

  const open = async (kind, subject) => {
    const entry = await lookup.find(kind, subject);
    if (!entry?.text) {
      host.notify('No biography found');
      return;
    }
    host.dialog.open({
      title: subject.name,
      styles,
      async render(container, signal) {
        let current = entry;
        let facts = entry.facts;
        show(container, current, facts);
        // the facts, and a newer text when this one is a day old
        const [newFacts, newer] = await Promise.all([
          facts ? facts : lookup.facts(kind, subject).catch(() => undefined),
          Date.now() - entry.at > DAY
            ? lookup
                .find(kind, subject, { refresh: true })
                .catch(() => undefined)
            : undefined,
        ]);
        if (signal.aborted) return;
        if (newer?.text) current = newer;
        facts = newFacts ?? newer?.facts ?? facts;
        show(container, current, facts);
      },
    });
  };

  const available = kind => async subject => {
    try {
      return Boolean((await lookup.find(kind, subject))?.text);
    } catch (error) {
      console.warn('Biography: lookup failed', error);
      return false;
    }
  };

  host.artistActions.define('biography', {
    available: available('artist'),
    run: artist => open('artist', artist),
  });
  host.albumActions.define('about', {
    available: available('album'),
    run: album => open('album', album),
  });

  const follow = () => {
    host.artistActions.setHidden('biography', !host.settings.get('artist'));
    host.albumActions.setHidden('about', !host.settings.get('album'));
  };
  follow();
  // any change, also of language or source, makes the pages ask again
  host.settings.on('change', follow);
}
