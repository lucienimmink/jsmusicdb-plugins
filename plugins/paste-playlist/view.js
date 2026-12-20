/**
 * The form on the playlists page: a name, the pasted text, and what was
 * found of it. What is found shows as the playlist under the form while the
 * user types; the text is kept, so it is there again next time.
 */
import { find } from './find.js';
import { parse } from './parse.js';

/** How long typing rests before the text is read, in ms. */
const REST = 400;
const DRAFT = 'draft';
const NAME = 'Pasted playlist';

const EXAMPLE = [
  'Radiohead - Paranoid Android',
  'Karma Police by Radiohead',
  '3. Daft Punk – One More Time (5:20)',
].join('\n');

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function drawSource(host, container, source) {
  const { html, render } = host.lit;
  const { signal } = source;
  const draft = (await host.storage.get(DRAFT)) ?? {};
  const state = {
    name: String(draft.name ?? ''),
    text: String(draft.text ?? ''),
    /** What the last reading found: undefined before, or while reading. */
    results: undefined,
    reading: false,
  };
  let timer;
  let generation = 0;

  const read = async () => {
    const mine = ++generation;
    const tracks = parse(state.text);
    state.reading = tracks.length > 0;
    draw();
    const results = tracks.length
      ? await find(host.library, tracks, { signal })
      : [];
    if (mine !== generation || signal.aborted) return;
    state.results = results;
    state.reading = false;
    draw();
    await source.show({
      name: state.name.trim() || NAME,
      tracks: results.flatMap(({ found }) => (found ? [found.id] : [])),
    });
  };
  const changed = () => {
    clearTimeout(timer);
    timer = setTimeout(read, REST);
    void host.storage.set(DRAFT, { name: state.name, text: state.text });
  };
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });

  const onName = event => {
    state.name = event.target.value;
    changed();
  };
  const onText = event => {
    state.text = event.target.value;
    changed();
  };
  const onFile = async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    state.text = await file.text();
    if (!state.name.trim()) state.name = file.name.replace(/\.[^.]+$/, '');
    changed();
    draw();
  };
  const clear = () => {
    state.text = '';
    state.name = '';
    changed();
    draw();
  };

  const summary = () => {
    const { results, reading } = state;
    if (reading) return 'Looking for the tracks…';
    if (!results?.length) return 'No tracks yet';
    const found = results.filter(({ found }) => found).length;
    return found === results.length
      ? `Found ${count(found, 'track')}`
      : `Found ${found} of ${count(results.length, 'track')}`;
  };

  const missing = () => (state.results ?? []).filter(({ found }) => !found);

  const view = () => html`
    <div class="boxed-list">
      <div class="entry-row">
        <input
          id="paste-name"
          type="text"
          placeholder=" "
          autocomplete="off"
          .value=${state.name}
          @input=${onName}
        />
        <label for="paste-name">Name</label>
      </div>
      <label class="row">
        <span class="row-text">
          <span class="row-title">Open a file…</span>
          <span class="row-subtitle">An M3U, PLS or text file</span>
        </span>
        <input
          type="file"
          accept=".m3u,.m3u8,.pls,.txt,.csv,text/plain,audio/x-mpegurl"
          hidden
          @change=${onFile}
        />
      </label>
    </div>
    <textarea
      rows="10"
      spellcheck="false"
      aria-label="Tracks, one per line"
      aria-describedby="paste-help"
      placeholder=${EXAMPLE}
      .value=${state.text}
      @input=${onText}
    ></textarea>
    <div class="boxed-list">
      <div class="row">
        <span class="row-text">
          <span class="row-title" role="status">${summary()}</span>
          <span class="row-subtitle" id="paste-help"
            >One track per line: Artist - Title, Title - Artist or Title by
            Artist. Numbers and lengths are left out.</span
          >
        </span>
        <span class="row-suffix">
          <button
            class="btn btn-destructive"
            ?disabled=${!state.text && !state.name}
            @click=${clear}
          >
            Clear
          </button>
        </span>
      </div>
      ${missing().map(
        ({ line }) =>
          html`<div class="row">
            <span class="row-text">
              <span class="row-title">${line}</span>
              <span class="row-subtitle">Not in your collection</span>
            </span>
          </div>`,
      )}
    </div>
  `;
  const draw = () => {
    if (!signal.aborted) render(view(), container);
  };

  draw();
  if (state.text) await read();
}
