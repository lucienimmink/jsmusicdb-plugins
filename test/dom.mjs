/**
 * A DOM for Node (happy-dom) with the real Lit on it, to test what a plugin
 * renders. Import this before the plugin; `node --test` runs every test file
 * in a process of its own, so other tests stay without a DOM.
 */
import { Window } from 'happy-dom';

const window = new Window({ url: 'https://app.example/' });
for (const key of Object.getOwnPropertyNames(window)) {
  // Node's own globals stay, such as AbortSignal, setTimeout and console
  if (!(key in globalThis)) globalThis[key] = window[key];
}
globalThis.window = window;
globalThis.document = window.document;

// after the DOM is there: Lit looks for it as it loads
const [lit, { classMap }, { ifDefined }, { repeat }, { styleMap }] =
  await Promise.all([
    import('lit'),
    import('lit/directives/class-map.js'),
    import('lit/directives/if-defined.js'),
    import('lit/directives/repeat.js'),
    import('lit/directives/style-map.js'),
  ]);

/** For fakeHost({ lit, styles }): host.lit, and empty shared stylesheets. */
export const dom = {
  lit: { ...lit, classMap, ifDefined, repeat, styleMap },
  styles: Object.fromEntries(
    [
      'buttons',
      'forms',
      'boxedList',
      'container',
      'headers',
      'smallMuted',
      'layout',
      'toggleGroup',
      'tag',
      'statusPage',
      'pageTitle',
    ].map(name => [name, new window.CSSStyleSheet()]),
  ),
};

/** The text of what matches in an element's shadow root, spaces collapsed. */
export const text = (element, selector) =>
  [...element.shadowRoot.querySelectorAll(selector)].map(found =>
    found.textContent.replace(/\s+/g, ' ').trim(),
  );

/** Waits until `check` no longer throws, and gives what it returns. */
export const until = async (check, timeout = 2000) => {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise(resolve => setTimeout(resolve, 1));
    }
  }
};
