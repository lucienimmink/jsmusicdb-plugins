import './dom.mjs';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { activate } from '../plugins/note-wheel/index.js';
import { follow, noteLevels, noteOf } from '../plugins/note-wheel/notes.js';
import { openVisualizer } from './visualizers.mjs';

const near = (actual, expected, within = 0.001) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≉ ${expected}`);
const named = (calls, name) => calls.filter(([called]) => called === name);

afterEach(() => mock.restoreAll());

const RATE = 48000;
const SIZE = 16384;

/** What an analyser gives for these tones, `[hertz, dB]`. */
const spectrum = (...tones) => {
  const frequencies = new Float32Array(SIZE / 2).fill(-120);
  for (const [hertz, db] of tones) {
    const top = (hertz * SIZE) / RATE;
    for (let at = Math.floor(top) - 2; at <= top + 3; at++) {
      frequencies[at] = Math.max(frequencies[at], db - 8 * (at - top) ** 2);
    }
  }
  return frequencies;
};

describe('the notes', () => {
  it('are those of their frequencies, in every octave', () => {
    assert.equal(noteOf(440), 9);
    assert.equal(noteOf(110), 9);
    assert.equal(noteOf(261.63), 0);
    assert.equal(noteOf(493.88), 11);
  });
  it('light up for a chord, and not for what is much softer', () => {
    const chord = spectrum(
      [130.81, -30],
      [164.81, -30],
      [196, -30],
      [740, -80],
    );
    const levels = noteLevels(chord, RATE);
    for (const note of [0, 4, 7]) near(levels[note], 1, 0.1);
    assert.equal(levels.filter(level => level > 0).length, 3);
  });
  it('are dim when it is all soft, and off in silence', () => {
    near(Math.max(...noteLevels(spectrum([440, -65]), RATE)), 0.4, 0.05);
    const silence = new Float32Array(SIZE / 2).fill(-Infinity);
    assert.deepEqual(noteLevels(silence, RATE), new Array(12).fill(0));
  });
  it('fade as fast with any number of frames', () => {
    let level = 1;
    for (let i = 0; i < 10; i++) level = follow(level, 0, 10);
    near(level, follow(1, 0, 100));
  });
});

it('draws twelve notes, from the top of the right half', async () => {
  const { root, frame } = await openVisualizer(activate, 'note-wheel');
  const notes = side =>
    [...root.querySelectorAll(`.${side} text`)].map(text => text.textContent);
  assert.deepEqual(notes('right'), ['C', 'C♯', 'D', 'D♯', 'E', 'F']);
  assert.deepEqual(notes('left'), ['F♯', 'G', 'G♯', 'A', 'A♯', 'B']);
  assert.equal(frame(1000), false);
});
