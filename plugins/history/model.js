/**
 * What the parts of the plugin share. In comments here and elsewhere:
 *
 * - a source is `{ kind: 'lastfm' | 'listenbrainz', user }`;
 * - an item of a ranking is `{ name, artist?, album?, plays, mbid? }`, with
 *   the artist for an album or a track, and the album of a track when the
 *   service knows it;
 * - times are Unix seconds.
 */
export const PERIODS = [
  { id: 'week', label: 'Week', previous: 'last week' },
  { id: 'month', label: 'Month', previous: 'last month' },
  { id: 'year', label: 'Year', previous: 'last year' },
  { id: 'all', label: 'All time' },
];

export const isPeriod = value => PERIODS.some(({ id }) => id === value);

/** The period of a choice in the settings, whose options are the labels. */
export const periodOf = label =>
  PERIODS.find(period => period.label === label)?.id ?? 'week';

export const SOURCE_NAME = {
  lastfm: 'Last.fm',
  listenbrainz: 'ListenBrainz',
};

/** The kind of source of a choice in the settings. */
export const kindOf = name =>
  Object.keys(SOURCE_NAME).find(kind => SOURCE_NAME[kind] === name);

/** What a bar of the timeline stands for. */
export const unitOf = period =>
  ({ year: 'month', all: 'year' })[period] ?? 'day';

/** How many of each the rankings show at most. */
export const RANKING_SIZE = 50;

export const DAY = 24 * 60 * 60;

/** Scrobbles per weekday (0 is Monday) and hour (0 to 23). */
export const emptyClock = () =>
  Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));

/** The change in percent, or undefined with nothing to compare with. */
export const change = (now, before) =>
  now === undefined || !before
    ? undefined
    : Math.round(((now - before) / before) * 100);

/** Dates and numbers as the app writes them: its English is British. */
export const localeOf = language => (language === 'en' ? 'en-GB' : language);

export const formats = language => {
  const locale = localeOf(language);
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    signDisplay: 'exceptZero',
  });
  return {
    locale,
    number: value => number.format(value),
    /** "+12%" for 12. */
    percent: value => percent.format(value / 100),
    plural: (count, one, many) =>
      `${number.format(count)} ${count === 1 ? one : many}`,
  };
};
