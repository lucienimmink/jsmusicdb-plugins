/** AutoEQ's results, as its repository on GitHub has them. */
const RESULTS =
  'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results';
const KEPT = 'index';
/** The list is read again after a month. */
const FRESH = 30 * 86_400_000;

const LINE = /^- \[(.+)\]\(\.\/(.+)\) by (.+)$/;

/** Reads INDEX.md: `- [Name](./folder) by someone on a rig` per line. */
export const parseIndex = text =>
  text.split(/\r?\n/).flatMap(line => {
    const [, name, path, by] = LINE.exec(line) ?? [];
    return name && !/(^|\/)\.\.(\/|$)/.test(path) ? [{ name, path, by }] : [];
  });

const plain = text =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** The profiles that hold every word, those that start with it all first. */
export const search = (profiles, query) => {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const whole = words.join(' ');
  const rank = ({ name }) => {
    const text = plain(name);
    if (text === whole) return 0;
    if (text.startsWith(whole)) return 1;
    return text.includes(whole) ? 2 : 3;
  };
  return profiles
    .filter(({ name }) => words.every(word => plain(name).includes(word)))
    .map(profile => ({ profile, rank: rank(profile) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ profile }) => profile);
};

export function createProfiles(host) {
  const read = async path => {
    const response = await fetch(`${RESULTS}/${path}`, { signal: host.signal });
    if (!response.ok) throw new Error(`GitHub answers ${response.status}`);
    return response.text();
  };
  let reading;
  const readList = async () => {
    const kept = await host.storage.get(KEPT);
    if (kept && Date.now() - kept.at < FRESH) return kept.profiles;
    try {
      const profiles = parseIndex(await read('INDEX.md'));
      if (!profiles.length) throw new Error('AutoEQ has no list');
      await host.storage.set(KEPT, { at: Date.now(), profiles });
      return profiles;
    } catch (error) {
      // offline: the old list is good enough
      if (kept) return kept.profiles;
      throw error;
    }
  };
  return {
    list() {
      reading ??= readList();
      reading.catch(() => (reading = undefined));
      return reading;
    },
    /** The parametric equalizer of a profile, as Equalizer APO text. */
    text({ path }) {
      const folder = path.split('/').at(-1);
      return read(`${path}/${folder}%20ParametricEQ.txt`);
    },
  };
}
