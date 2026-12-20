/** A pause between lines of at least this long, in seconds, gets the dots. */
export const GAP = 5;

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const STAMPS = /^\s*(?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+/;
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;
const OFFSET = /^\s*\[offset:\s*([+-]?\d+)\s*\]/im;

const seconds = ([, minutes, secs, fraction = '0']) =>
  Number(minutes) * 60 + Number(secs) + Number(`0.${fraction}`);

/**
 * Reads timed lyrics (LRC) into lines in order: `{ time, text }`, in seconds,
 * or `{ time, gap }` for a pause of `gap` seconds, such as an intro. A line
 * may have several times, words may have their own (left out), and
 * `[offset:…]` moves them all, positive for sooner. Undefined when nothing in
 * the text has a time.
 */
export function parseLrc(source) {
  const offset = Number(OFFSET.exec(source)?.[1] ?? 0) / 1000;
  const texts = new Map();
  for (const row of source.split(/\r?\n/)) {
    const stamps = STAMPS.exec(row)?.[0];
    if (!stamps) continue;
    const text = row
      .slice(stamps.length)
      .replace(WORD_STAMP, '')
      .replace(/\s+/g, ' ')
      .trim();
    for (const stamp of stamps.matchAll(STAMP)) {
      const time = Math.max(0, seconds(stamp) - offset);
      // two texts at one time, such as a translation, are one line
      texts.set(time, [texts.get(time), text].filter(Boolean).join('\n'));
    }
  }
  const timed = [...texts]
    .map(([time, text]) => ({ time, text }))
    .sort((a, b) => a.time - b.time);
  if (!timed.some(({ text }) => text)) return undefined;

  if (timed[0].time > 0 && timed[0].text) timed.unshift({ time: 0, text: '' });
  return timed.flatMap((line, index) => {
    if (line.text) return [line];
    // an empty line ends a verse: a pause until the next one with text
    if (index && !timed[index - 1].text) return [];
    const next = timed.slice(index + 1).find(({ text }) => text);
    const gap = next ? next.time - line.time : 0;
    return gap >= GAP ? [{ time: line.time, gap }] : [];
  });
}
