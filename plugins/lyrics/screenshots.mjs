/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots lyrics`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */

// Made-up lyrics, as LRCLIB would give them for any track: a line every two
// seconds from 0:48, so the screenshots, at 1:00, mark the seventh, and the
// animation from there goes on to the next line four times.
const LINES = [
  'Paper boats on the kitchen floor',
  'Every one with a name',
  'We count the windows, close the door',
  'And none of them look the same',
  'Hold the lantern up',
  'A little higher now',
  'Somebody left the radio on',
  'Humming the long way round',
  'The harbour keeps a light for us',
  'The tide can take its time',
  'Fold the corners, smooth the dust',
  'And send them down the line',
  'Hold the lantern up',
  'A little higher now',
];
const stamp = seconds =>
  `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}.00]`;
const syncedLyrics = LINES.map(
  (line, i) => `${stamp(48 + 2 * i)} ${line}`,
).join('\n');

// Shows or hides the lyrics, which the app remembers on the device: on for
// the screenshots, in both layouts, and off again for those of the others.
const toggle = async ({ navigate, click, sleep }) => {
  await navigate('/playing');
  await click('Lyrics');
  await sleep(500);
};

export default {
  mocks: [
    {
      url: 'https://lrclib.net/api/get',
      json: { syncedLyrics, plainLyrics: LINES.join('\n') },
    },
  ],
  setup: toggle,
  teardown: toggle,
  shots: [
    {
      name: 'lyrics',
      route: '/playing',
      settle: 3000,
      animation: { duration: 8500 },
    },
  ],
};
