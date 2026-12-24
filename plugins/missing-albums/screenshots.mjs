/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots missing-albums`; see scripts/screenshots.mjs. This file
 * stays out of the plugin's zip.
 */

// Releases of the artist the screenshots use, as if MusicBrainz was asked
// before: [id, date, title, artists]. They are all said to be albums, singles
// and EPs too, so that with the settings as they are some are missing.
const RELEASES = [
  ['88752239-989a-3b48-91f6-62ca974d2b32', '1995', 'Sail Away to Avalon'],
  ['c1ab78c7-e895-3151-9c84-0f296cce8b1e', '1995', 'The Final Experiment'],
  ['5bb6368e-a6aa-39bb-8a2a-c961f5e9ee44', '1996', 'The Stranger From Within'],
  ['ddfc760e-7288-3503-b052-9e8260757891', '1996-10-07', 'Actual Fantasy'],
  [
    '7964d6a1-c568-3620-ba36-5d3626da55f4',
    '1998',
    'Into the Electric Castle: A Space Opera',
  ],
  ['709c07f3-0899-3a4a-a424-782324b660dd', '2000', 'Temple of the Cat'],
  ['f0e30af9-2682-3a5e-83e0-4f4ed9dc6632', '2000', 'Ayreonauts Only'],
  [
    '4c5839ba-b652-3346-87dc-ba3ba891cc39',
    '2000-05-26',
    'Universal Migrator, Part 1: The Dream Sequencer',
  ],
  [
    'aa296166-9a29-3b59-8b48-1d80f789ca81',
    '2000-05-26',
    'Universal Migrator, Part 2: Flight of the Migrator',
  ],
  ['23a27238-001a-356a-b468-5d7cba19fa0a', '2004-04-19', 'Day Eleven: Love'],
  ['d220f354-c66e-3747-8a69-670f5a445610', '2004-05-24', 'The Human Equation'],
  ['b082b27b-49e5-37e2-8173-f637f91c42c1', '2004-07-26', 'Loser'],
  [
    'b75ed627-2e45-42e4-9546-90d20b64f7a7',
    '2004-07-26',
    'Universal Migrator, Part I & II',
  ],
  [
    '70be9840-6974-4532-b926-fb0c02856b57',
    '2004-12-06',
    'Actual Fantasy: Revisited',
  ],
  ['edea490d-0577-4992-800e-3c1411e4272e', '2005-06-16', 'Come Back to Me'],
  ['9f320611-1b34-3460-8db5-d4ef421d4751', '2008-01-25', '01011001'],
  [
    'c878e5f1-a833-3c0a-b60a-e2e2f0c5784d',
    '2008-04-25',
    'Elected',
    ['Ayreon', 'Avantasia'],
  ],
  ['acb1cf12-6dfc-3794-9f0a-2bf1b3b0c1e7', '2008-11-07', 'Timeline'],
  [
    '6281bcfe-058e-4cd3-85bc-66f47c28960b',
    '2013-09-25',
    'The Theory of Everything',
  ],
  ['95834b04-1f71-4190-bf11-baddbe79ec23', '2013-10-25', 'Limited Edition 7″'],
  [
    '05342745-73b1-4d28-9e78-3bd51c4544b9',
    '2016-06-17',
    'The Theater Equation',
  ],
  ['a2e5bab3-af18-4f8f-a5f6-0a140d14ea13', '2017-04-28', 'The Source'],
  ['9f21091e-37e9-4c43-af16-6b02e1875c0a', '2018-03-30', 'Ayreon Universe'],
  [
    'e0d39a17-453d-4b14-865c-53b84896fad8',
    '2020-03-27',
    'Electric Castle Live and Other Tales',
  ],
  [
    'bd9fccde-7201-471c-8d3e-0a5d20fdd82b',
    '2020-07-16',
    'Hopelessly Slipping Away / Get Out! Now!',
  ],
  ['e22d8ff8-4625-4e6a-ae6f-4d57dfe7e907', '2020-09-03', 'This Human Equation'],
  ['0f4b3a70-3d31-4d9e-aca6-94d63c72991b', '2020-09-17', 'Talk of the Town'],
  ['a7f9c284-ffc5-4640-b725-3ac559add563', '2020-09-25', 'Transitus'],
  [
    '2190c67e-8a1b-4827-bf63-0a3a2b379d71',
    '2020-11-26',
    'The Last Day of War and the First Day of Peace',
  ],
  [
    '87a3281f-303f-4877-88ad-2c1d758d3abe',
    '2022-09-07',
    'Into the Black Hole (2022 remixed & remastered)',
  ],
  [
    'e2c596e8-b6c0-45ea-a4e9-7aef57abb838',
    '2022-10-12',
    'And the Druids Turn to Stone (2022 remixed & remastered)',
  ],
  [
    'a330cb5c-f0b4-40ff-b393-dd5efac7c58b',
    '2024-05-17',
    '01011001: Live Beneath the Waves',
  ],
  [
    'd045d132-65fd-475e-b620-e935a20ee429',
    '2025-01-30',
    'Day Two: Isolation (2025 remixed & remastered)',
  ],
  [
    '7dcd9732-5975-4805-a08c-fc5a24374fb8',
    '2026-05-04',
    '30th Anniversary: An Amazing Flight Through Time',
  ],
];

const ARTIST = '7bbfd77c-1102-4831-9ba8-246fb67460b3';

// The release group of an album in the collection that has another title on
// MusicBrainz, by the release in its tags.
const OWNED = {
  // Into the Electric Castle
  '76c30764-8617-4264-b598-3a28c8b093fa':
    '7964d6a1-c568-3620-ba36-5d3626da55f4',
};

export default {
  // MusicBrainz is never asked, as it doesn't always answer: it doesn't know
  // any other album
  mocks: [{ url: ['musicbrainz.org/ws/2', '/release/'], status: 404 }],
  storage: {
    ...Object.fromEntries(
      Object.entries(OWNED).map(([release, group]) => [
        `release:${release}`,
        group,
      ]),
    ),
    [`artist:${ARTIST}`]: {
      // the mocks' "now", or later: never too old
      at: Date.now(),
      complete: true,
      groups: RELEASES.map(([id, date, title, artists = ['Ayreon']]) => ({
        id,
        title,
        type: 'Album',
        secondary: [],
        date,
        credit: artists.join(' & '),
        artists,
      })),
    },
  },
  shots: [
    {
      name: 'missing-albums',
      route: 'artist',
      prepare: async ({ click, page }) => {
        await click('Missing albums');
        await page.waitForSelector('>>> dialog[open] .boxed-list', {
          timeout: 15000,
        });
        // until your own albums with another title are checked
        await page.waitForFunction(
          () => {
            const dialog = document
              .querySelector('lit-musicdb')
              ?.shadowRoot?.querySelector('plugin-dialog');
            const status = (
              dialog ?? document.querySelector('plugin-dialog')
            )?.shadowRoot?.querySelector('[role="status"]');
            return status && !status.textContent.includes('Checking');
          },
          { timeout: 60000 },
        );
      },
    },
  ],
};
