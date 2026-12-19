import { isFresh } from './cache.js';

/**
 * One view of the page (the overview, the timeline or the clock), as a
 * reactive controller: shows the kept answer at once, and fetches a newer
 * one when it is more than an hour old. A failure stays in this view: with a
 * kept answer it is only marked out of date.
 */
export class Resource {
  value = undefined;
  error = false;
  /** Shown from the cache because a newer answer could not be fetched. */
  outdated = false;
  #request = 0;
  #element;
  #view;

  constructor(element, view) {
    this.#element = element;
    this.#view = view;
    element.addController(this);
  }

  hostDisconnected() {
    this.#request++;
  }

  async load(data, source, period, force = false) {
    const request = ++this.#request;
    const current = () => request === this.#request;
    this.error = false;
    this.outdated = false;
    if (!source) {
      this.value = undefined;
      this.#element.requestUpdate();
      return;
    }
    const cached = await data.cache.read(this.#view, source, period);
    if (!current()) return;
    this.value = cached?.value;
    this.#element.requestUpdate();
    if (cached && isFresh(cached) && !force) return;
    try {
      const value = await data.fetch(this.#view, source, period);
      if (!current()) return;
      this.value = value;
    } catch (error) {
      if (!current()) return;
      console.error(`Unable to load the listening ${this.#view}:`, error);
      if (cached) this.outdated = true;
      else this.error = true;
    }
    this.#element.requestUpdate();
  }
}
