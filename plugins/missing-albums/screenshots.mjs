/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots missing-albums`; see scripts/screenshots.mjs. This file
 * stays out of the plugin's zip.
 */

// Releases of the artist the screenshots use, as if MusicBrainz was asked
// before: [id, date, title, artists]. They are all said to be albums, singles
// and EPs too, so that with the settings as they are some are missing.
// Some singles without a cover are left out.
const RELEASES = [
  ['c3826e0f-ce3e-347e-9d15-5ec0efc0a2e3', '2003-06-05', 'The Phantom Agony'],
  ['2fa4866d-4292-3a53-b9c4-ac5bb2fbee1d', '2004-01-08', 'Feint'],
  ['9360576c-6119-38e6-8423-bad9038c195e', '2004-05-16', 'Cry for the Moon'],
  [
    '42a677fd-6259-3fb7-af29-57b503844610',
    '2004-09-30',
    'We Will Take You With Us: 2 Meter Sessies',
  ],
  ['c0dcb42e-46d5-3600-b022-fb9c4b825575', '2005-04-21', 'Consign to Oblivion'],
  ['f1ec6315-9f25-3e6e-a8a0-f102da540308', '2005-04-25', 'Solitary Ground'],
  [
    '86873064-6c1d-3b1c-b1fb-fb912dbb6fb0',
    '2005-09-15',
    'The Score: An Epic Journey',
  ],
  [
    'fb786bde-8743-3daf-a234-69b5a1c891bc',
    '2005-10-28',
    'Quietus (Silent Reverie)',
  ],
  [
    'f2ff8459-febc-30ee-89f7-f0e197ab1688',
    '2006-05-04',
    'The Road to Paradiso',
  ],
  ['b5b5e9b2-321d-38c5-a57f-363e90761fcb', '2007-08', 'Never Enough'],
  [
    'edf1d39e-10db-3e61-a48b-60892b06c7e9',
    '2007-08-28',
    'The Divine Conspiracy',
  ],
  ['36104e4c-a60f-4499-aa5b-51b98cc35b09', '2008-06-27', 'Chasing the Dragon'],
  [
    '69ef7ca4-70ec-4b1a-a252-1ebe7381a409',
    '2009',
    'Martyr of the Free Word / From the Heaven of My Heart',
    ['Epica', 'Amorphis'],
  ],
  [
    'fb42b52e-1875-3ee4-a9d0-b0468705e68b',
    '2009-05-08',
    'The Classical Conspiracy: Live in Miskolc, Hungary',
  ],
  [
    'e383f187-c702-4362-b56a-dad7082e5347',
    '2009-10-16',
    'Design Your Universe',
  ],
  [
    '7bcdb0c3-3eee-4375-9190-e72c838f4af0',
    '2010-05-14',
    'The Singles Collection',
  ],
  ['725f71e1-927d-4869-8ad8-708bcca95d50', '2010-10-15', 'This Is the Time'],
  ['e4e3973c-2da9-41fa-ae60-a510dbc079aa', '2012-02-03', 'Storm the Sorrow'],
  [
    '6bbb097b-3c50-456b-956c-1e511a69527a',
    '2012-03-07',
    'Requiem for the Indifferent',
  ],
  [
    '96819ac4-120e-46f7-be40-20dd4ac6e5ed',
    '2012-09-21',
    'Forevermore',
    ['Ruurd Woltring', 'Epica'],
  ],
  ['3b0a51ca-d836-446c-aa7c-e7e3f39af824', '2013-10-14', 'Best Of'],
  [
    '9d62f8ff-23a5-4510-9473-8265da194b57',
    '2013-11-08',
    'Retrospect: 10th Anniversary',
  ],
  [
    'dead8726-cf9a-42d8-9f66-05df48d1fec1',
    '2014-01-28',
    'Classical Goes Metal: Metal Covers of Classical Songs by Epica and Therion from Carmina Burana, Pirates of the Caribbean, Star Wars, Mozart, Dvorak, Verdi, Spiderman & More',
    ['Epica', 'Therion'],
  ],
  [
    '42047106-75ea-429a-a915-845933ed5367',
    '2014-03-14',
    'The Essence of Silence',
  ],
  ['0bacf0a9-1709-4206-9896-b12818688266', '2014-04-04', 'Unchain Utopia'],
  ['2fdb33fc-921d-4408-b0f0-da2a0f2f9952', '2014-04-30', 'The Quantum Enigma'],
  [
    'edbd1c13-accc-4cc7-b325-bd6434ea542a',
    '2014-05-02',
    'The Quantum Enigma (B-Sides)',
  ],
  [
    '34fbf390-e0eb-4fa4-9ce7-ef2c18513209',
    '2016-07-29',
    'Universal Death Squad',
  ],
  [
    '9bbc36a7-1d28-43eb-ab56-c2a9988b9de4',
    '2016-09-30',
    'The Holographic Principle',
  ],
  ['d0b55b46-e63c-4c9f-a271-6d631b15e2f8', '2017-09-01', 'The Solace System'],
  [
    'ba6f417a-5105-41c5-859e-f1eac35dc454',
    '2017-12-20',
    'Epica vs Attack on Titan Songs',
  ],
  [
    '6df7fd0c-02c8-4a72-bfba-dc1ce937470a',
    '2018-05-25',
    'Crimson Bow and Arrow',
  ],
  [
    'c86f8b80-4ace-46b8-b864-0c7163e9ade4',
    '2018-06-22',
    'If Inside These Walls Was a House',
  ],
  [
    'b1ccc65a-9a8b-49b6-82e0-7ab91c6b8c49',
    '2018-10-26',
    'Beyond the Matrix – The Battle',
    ['Epica', 'Metropole Orkest'],
  ],
  ['86d8157e-4677-4548-8862-c0571ec8ab24', '2019-09-06', 'Kingdom of Heaven'],
  [
    'd1175879-c954-4ead-9351-4d3d4e5cba7d',
    '2019-10-04',
    'The Acoustic Universe',
  ],
  ['498ff9c6-58f4-4a73-a1f6-9658c40fb55a', '2020-10-09', 'Abyss of Time'],
  ['4839916e-0219-48c2-9b37-ca5ea8f6aa56', '2021-02-21', 'Ωmega'],
  ['c946cfc7-49a7-480d-8d12-3802b214c1a6', '2021-02-25', 'Omegacoustic'],
  ['93cd9e46-e87f-41e8-9323-ad4bad29a9bc', '2021-12-03', 'Ωmega Alive'],
  [
    'd4455a04-373f-4f80-bb49-726ab70b9fdf',
    '2022-08-11',
    'Run for a Fall (acoustic)',
  ],
  ['6d93fb02-5f79-42d6-868c-a00e5128c18a', '2022-09-02', 'Live at Paradiso'],
  [
    'b3739e4c-bf20-4b77-a3dc-d6e7558c09d7',
    '2022-09-02',
    'We Still Take You With Us – The Early Years',
  ],
  [
    '665a20d5-6907-439b-9e4c-1142cf241bd4',
    '2022-10-12',
    'The Great Tribulation',
    ['Epica', 'Fleshgod Apocalypse'],
  ],
  ['476752c9-d33e-443a-b028-4cd06b52cedf', '2022-11-11', 'The Alchemy Project'],
  [
    'c718a454-4458-4d80-bfc1-427f44bc92d1',
    '2023-10-06',
    'Live at the AFAS Live',
  ],
  ['8dfbceb8-b9cd-49c0-99ee-6eb2625e9366', '2024-11-13', 'Arcana'],
  ['16327b91-b9ce-4f3b-8fa9-52194740d692', '2025-01-30', 'Cross the Divide'],
  ['8c51bac4-b36b-4eb5-8501-feb33e827f2e', '2025-03-12', 'T.I.M.E.'],
  ['b465e11f-6688-4e1d-b09a-e088fd98c4eb', '2025-04-11', 'Aspiral'],
  [
    'ae1a62bf-e3b2-404f-a32f-205b4354af8e',
    '2026-10-02',
    'Live at the Symphonic Synergy',
  ],
];

const ARTIST = '21985b14-1b0d-44fe-b357-310b29bba510';

// The release group of an album in the collection that has another title on
// MusicBrainz, by the release in its tags.
const OWNED = {
  // Retrospect
  '56b5a61b-187a-4049-ac24-faf764f25441':
    '9d62f8ff-23a5-4510-9473-8265da194b57',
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
      groups: RELEASES.map(([id, date, title, artists = ['Epica']]) => ({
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
        // and until the covers in view are there: they come from elsewhere, and
        // one that never answers is not worth more than this
        await page
          .waitForFunction(
            () => {
              const dialog = document
                .querySelector('lit-musicdb')
                ?.shadowRoot?.querySelector('plugin-dialog');
              const covers = [
                ...((
                  dialog ?? document.querySelector('plugin-dialog')
                )?.shadowRoot?.querySelectorAll('album-art') ?? []),
              ].filter(({ visible }) => visible === 'true');
              return covers.length && covers.every(({ loading }) => !loading);
            },
            { timeout: 30000, polling: 500 },
          )
          .catch(() => {});
      },
    },
  ],
};
