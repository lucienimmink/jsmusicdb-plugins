/**
 * The screenshots in README.md, taken in a running JSMusicDB with
 * `pnpm screenshots biography`; see scripts/screenshots.mjs. This file stays out
 * of the plugin's zip.
 */

// What Last.fm and MusicBrainz said about Ayreon on 21 December 2026, cut
// down to what the plugin reads, so the dialog shows the same every time.
// Last.fm's text is CC BY-SA, as the dialog says.
const lastfm = {
  artist: {
    name: 'Ayreon',
    mbid: '7bbfd77c-1102-4831-9ba8-246fb67460b3',
    url: 'https://www.last.fm/music/Ayreon',
    bio: {
      content:
        'Ayreon is a musical project by Dutch songwriter, singer, musician and record producer Arjen Anthony Lucassen. Ayreon\'s music is described as progressive rock, progressive metal and power metal sometimes combined with genres such as folk, electronica, experimental and classical music. The majority of Ayreon\'s albums are dubbed "rock operas" (or "metal operas") because the albums contain complex storylines featuring a host of characters, usually with each one being represented by a unique vocalist.\n\nEach Ayreon album tells a different story, but all, with the exceptions of Actual Fantasy, The Theory of Everything, and Transitus, take place in the same fictional, science fiction universe; additionally, Lucassen\'s solo album Lost in the New Real is also set in the Ayreon universe. Ayreon\'s music is characterized by the use of traditional instruments in rock music (guitars, bass guitar, drums, analogue synthesizers, electric organs) mixed with instruments more native to folk and classical music (e.g. mandolins, violins, violas, celli, flutes, sitars and didgeridoos). Lucassen writes the music and the lyrics, sings and plays most of the instruments on all of the Ayreon albums, alongside many guest musicians. His most regular collaborator is drummer Ed Warby.\n\nDue to the project\'s particular nature, Ayreon live performances are rare, and no official Ayreon live show took place until 2017. Several Ayreon songs were first included in two live albums by other Lucassen bands: Live on Earth by Star One (2003) and Live in the Real World by Stream of Passion (2006).\n\nOrigins: The Final Experiment and Actual Fantasy (1995–1998)\n\nThe first Ayreon CD, released in 1995, is The Final Experiment, which has a mixture of science fiction and medieval themes. The album features thirteen singers and seven instrumentalists, most of them Dutch. The Final Experiment is often mentioned as one of the first metal operas. The album was originally titled Ayreon: The Final Experiment, with the artist listed as Arjen Lucassen, but upon re-release, the title was changed to The Final Experiment, and the artist was changed to Ayreon.\n\nActual Fantasy from 1996 is the only Ayreon album without a continuous story. With its individual fantasy stories, it can still be considered a concept album, though. There are only three singers and three instrumentalists on Actual Fantasy. Themes inspired by songs on this album can be found on later Ayreon releases, particularly the two Universal Migrator albums. The album did not sell as well as its predecessor.\n\nContinuation of the Ayreon storyline (1998–2008)\n\nThe double album Into the Electric Castle followed in 1998, continuing the Ayreon storyline from The Final Experiment. The album features eight singers, each playing a role of a single character, and eleven instrumentalists. Arjen has stated that he wanted this particular album to be a more flight-and-fancy-free record, or "pure escapism" than the previous albums\' more serious tones, and portrayed his characters in more of a B movie light. The album was a huge success and is widely regarded as one of Ayreon\'s best albums.\n\nThe twin Universal Migrator albums were released in 2000. The first album, The Dream Sequencer consists of soft, atmospheric progressive rock, whereas the second album, Flight of the Migrator, consists of a more heavy-metal theme. Both of the albums feature around ten singers supported by many instrumentalists. One of the more notable guests was Bruce Dickinson of Iron Maiden, who made an appearance on the Flight of the Migrator album.\n\nShortly following Universal Migrator came Ayreonauts Only, an album generally meant to be only for diehard fans of Ayreon. The album itself was the second to not follow a specific storyline; it instead contained alternate versions (With different vocalists or instrumentalists) of existing songs, or the original demos used when recording them. In addition, it contained a preview of Arjen\'s then-upcoming project, Ambeon. It is the only Ayreon album not to see re-release on InsideOut.\n\n<a href="https://www.last.fm/music/Ayreon">Read more on Last.fm</a>. User-contributed text is available under the Creative Commons By-SA License; additional terms may apply.',
    },
  },
};

const musicbrainz = {
  id: '7bbfd77c-1102-4831-9ba8-246fb67460b3',
  name: 'Ayreon',
  type: 'Group',
  area: {
    name: 'Netherlands',
  },
  'life-span': {
    end: null,
    begin: '1995',
    ended: false,
  },
  relations: [
    {
      type: 'member of band',
      direction: 'backward',
      artist: {
        name: 'Arjen Anthony Lucassen',
      },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: {
        name: 'Ed Warby',
      },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: {
        name: 'Joost van den Broek',
      },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: {
        name: 'Jeroen Goossens',
      },
    },
    {
      type: 'member of band',
      direction: 'backward',
      artist: {
        name: 'Ben Mathot',
      },
    },
    {
      type: 'wikidata',
      url: {
        resource: 'https://www.wikidata.org/wiki/Q727362',
      },
    },
  ],
};

export default {
  mocks: [
    {
      url: [
        'https://ws.audioscrobbler.com/',
        'method=artist.getinfo',
        'artist=Ayreon',
      ],
      json: lastfm,
    },
    {
      url: 'https://musicbrainz.org/ws/2/artist/7bbfd77c-1102-4831-9ba8-246fb67460b3',
      json: musicbrainz,
    },
  ],
  shots: [
    {
      name: 'biography',
      route: 'artist',
      prepare: async ({ click, page }) => {
        await click('Biography');
        await page.waitForSelector('>>> dialog[open]', { timeout: 15000 });
      },
    },
  ],
};
