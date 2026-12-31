/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots on-this-day`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
import { earlier } from './days.js';

// the day of JSMusicDB's screenshot mocks
const today = new Date('2026-12-19T20:00:00Z');
const listens = [
  ['HEX', 'Faun', 23],
  ['Dividing Lines', 'Threshold', 31],
  ['Some Great Reward', 'Depeche Mode', 12],
  ['The Blackening', 'Machine Head', 18],
];

export default {
  mocks: listens.map(([album, artist, plays], i) => ({
    url: ['user.getrecenttracks', `from=${earlier(today, i + 1)?.from}`],
    json: {
      recenttracks: {
        track: Array.from({ length: plays }, () => ({
          artist: { '#text': artist },
          album: { '#text': album },
        })),
      },
    },
  })),
  shots: [
    {
      name: 'on-this-day',
      route: '/',
      settle: 3000,
      prepare: async ({ page, sleep }) => {
        const panel = await page.waitForSelector('>>> ::-p-text(On this day)');
        await panel.evaluate(element =>
          element.scrollIntoView({ block: 'center' }),
        );
        await sleep(1500);
      },
    },
  ],
};
