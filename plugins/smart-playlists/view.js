/** The form on the playlists page: the smart playlists, and their rules. */
import { EMPTY, ORDERS, hasRules, pick } from './rules.js';

/** How long typing rests before the playlist is made, in ms. */
const REST = 400;
const SAVED = 'playlists';
const LAST = 'last';

const START = [
  { ...EMPTY, id: 'nineties', name: 'The nineties', from: '1990', to: '1999' },
  { ...EMPTY, id: 'epics', name: 'Ten minutes and more', longer: '10' },
];

const FIELDS = [
  ['artist', 'Artist, or some with commas between', 'text'],
  ['album', 'Album', 'text'],
  ['title', 'Title', 'text'],
  ['from', 'From year', 'numeric'],
  ['to', 'Up to year', 'numeric'],
  ['longer', 'At least so many minutes', 'decimal'],
  ['shorter', 'At most so many minutes', 'decimal'],
  ['limit', 'Number of tracks', 'numeric'],
];

const newId = () => Date.now().toString(36);

export async function drawSource(host, readTracks, container, source) {
  const { html, render } = host.lit;
  const { signal } = source;
  const number = value => value.toLocaleString(host.language);
  const playlists = (await host.storage.get(SAVED)) ?? structuredClone(START);
  const last = await host.storage.get(LAST);
  let rules = playlists.find(({ id }) => id === last) ?? playlists[0];
  let seed = Date.now();
  let summary = 'Reading your collection…';
  let types = [];
  let timer;
  let generation = 0;

  const make = async () => {
    const mine = ++generation;
    let all;
    try {
      all = await readTracks();
    } catch (error) {
      console.error('Unable to read the collection:', error);
      summary = 'Your collection could not be read';
      draw();
      return;
    }
    if (mine !== generation || signal.aborted) return;
    types = [...new Set(all.map(({ type }) => type))].filter(Boolean).sort();
    const found = pick(all, rules, seed);
    summary = !hasRules(rules)
      ? 'Fill in at least one rule'
      : found.total === found.tracks.length
        ? `${number(found.total)} tracks`
        : `${number(found.tracks.length)} of ${number(found.total)} tracks`;
    draw();
    await source.show({
      name: rules.name.trim() || 'Smart playlist',
      tracks: found.tracks.map(({ id }) => id),
    });
  };
  const save = () =>
    Promise.all([
      host.storage.set(SAVED, playlists),
      host.storage.set(LAST, rules.id),
    ]);
  const changed = (key, value) => {
    rules[key] = value;
    void save();
    clearTimeout(timer);
    timer = setTimeout(make, REST);
    draw();
  };
  const open = id => {
    rules = playlists.find(playlist => playlist.id === id) ?? playlists[0];
    void save();
    draw();
    void make();
  };
  const add = () => {
    const id = newId();
    playlists.push({ ...EMPTY, id, name: 'New playlist' });
    open(id);
  };
  const remove = () => {
    if (!confirm(`Delete the playlist ${rules.name}?`)) return;
    playlists.splice(playlists.indexOf(rules), 1);
    if (!playlists.length) add();
    else open(playlists[0].id);
  };
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });

  const entry = ([key, label, mode]) =>
    html`<div class="entry-row">
      <input
        id="smart-${key}"
        type="text"
        inputmode=${mode}
        placeholder=" "
        autocomplete="off"
        .value=${rules[key]}
        @input=${event => changed(key, event.target.value)}
      />
      <label for="smart-${key}">${label}</label>
    </div>`;
  const choice = (title, choices, value, onChange) =>
    html`<label class="row">
      <span class="row-text"><span class="row-title">${title}</span></span>
      <select @change=${event => onChange(event.target.value)}>
        ${choices.map(
          ([key, label]) =>
            html`<option value=${key} .selected=${key === value}>
              ${label}
            </option>`,
        )}
      </select>
    </label>`;

  const view = () => html`
    <div class="boxed-list">
      ${choice(
        'Playlist',
        playlists.map(({ id, name }) => [id, name.trim() || 'No name']),
        rules.id,
        open,
      )}
      ${entry(['name', 'Name', 'text'])}
    </div>
    <div class="boxed-list">
      ${FIELDS.map(entry)}
      ${choice(
        'File type',
        [
          ['', 'Any'],
          ...[...new Set([...types, rules.type])]
            .filter(Boolean)
            .map(type => [type, type.toUpperCase()]),
        ],
        rules.type,
        type => changed('type', type),
      )}
      ${choice('Order', Object.entries(ORDERS), rules.order, order =>
        changed('order', order),
      )}
    </div>
    <div class="boxed-list">
      <div class="row">
        <span class="row-text">
          <span class="row-title" role="status">${summary}</span>
        </span>
        <span class="row-suffix">
          ${
            rules.order === 'random'
              ? html`<button
                  class="btn btn-secondary"
                  @click=${() => {
                    seed = Date.now();
                    void make();
                  }}
                >
                  Shuffle
                </button>`
              : ''
          }
          <button class="btn btn-secondary" @click=${add}>New</button>
          <button class="btn btn-destructive" @click=${remove}>Delete</button>
        </span>
      </div>
    </div>
  `;
  const draw = () => {
    if (!signal.aborted) render(view(), container);
  };

  draw();
  await make();
}
