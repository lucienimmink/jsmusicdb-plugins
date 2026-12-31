/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots forgotten-albums`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */
const albums = [
  ['Wishmaster [Bonus Track]', 'Nightwish', 412],
  ['Violator', 'Depeche Mode', 287],
  ['Mutter', 'Rammstein', 243],
  ['The Source', 'Ayreon', 198],
];
const answer = list => ({
  topalbums: {
    album: list.map(([name, artist, playcount]) => ({
      name,
      artist: { name: artist },
      playcount: String(playcount),
    })),
  },
});

export default {
  mocks: [
    { url: ['user.gettopalbums', 'period=overall'], json: answer(albums) },
    { url: ['user.gettopalbums', 'period=12month'], json: answer([]) },
  ],
  shots: [
    {
      name: 'forgotten-albums',
      route: '/',
      settle: 3000,
      prepare: async ({ page, sleep }) => {
        const panel = await page.waitForSelector(
          '>>> ::-p-text(Forgotten albums)',
        );
        await panel.evaluate(element =>
          element.scrollIntoView({ block: 'center' }),
        );
        await sleep(1500);
      },
    },
  ],
};
