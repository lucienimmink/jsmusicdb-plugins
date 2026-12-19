import { DAY, emptyClock } from './model.js';

/** Unix seconds of a local date. */
const seconds = date => Math.floor(date.getTime() / 1000);

/**
 * The bars of a Last.fm timeline, in local time, the last one up to now: a
 * day each for a week (7) or a month (30), a month each for a year (12), and
 * a year each since the account was made for all time.
 */
export const lastfmBuckets = (period, now, registered) => {
  const end = seconds(now);
  const range = (from, to) => ({
    from: seconds(from),
    to: Math.min(seconds(to), end),
  });
  const year = now.getFullYear();
  const month = now.getMonth();
  if (period === 'week' || period === 'month') {
    const days = period === 'week' ? 7 : 30;
    const today = now.getDate();
    return Array.from({ length: days }, (_, i) => {
      const day = today - days + 1 + i;
      return range(new Date(year, month, day), new Date(year, month, day + 1));
    });
  }
  if (period === 'year') {
    return Array.from({ length: 12 }, (_, i) =>
      range(
        new Date(year, month - 11 + i, 1),
        new Date(year, month - 10 + i, 1),
      ),
    );
  }
  const first = registered ? new Date(registered * 1000).getFullYear() : year;
  return Array.from({ length: year - first + 1 }, (_, i) =>
    range(new Date(first + i, 0, 1), new Date(first + i + 1, 0, 1)),
  );
};

/** How far back the Last.fm rankings go, in seconds; none for all time. */
export const lastfmSpan = period =>
  ({ week: 7 * DAY, month: 30 * DAY, year: 365 * DAY })[period];

/** The weekday of a date, Monday first. */
const weekday = date => (date.getDay() + 6) % 7;

/** Counts scrobbles per local weekday and hour. */
export const clockFromTimes = times => {
  const counts = emptyClock();
  for (const time of times) {
    const date = new Date(time * 1000);
    counts[weekday(date)][date.getHours()]++;
  }
  return counts;
};

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/**
 * ListenBrainz's daily activity, per weekday name and UTC hour, moved into
 * local time. Half-hour time zones are rounded to the hour.
 */
export const clockFromUTC = (activity, offsetMinutes) => {
  const counts = emptyClock();
  const shift = Math.round(-offsetMinutes / 60);
  WEEKDAYS.forEach((name, day) => {
    for (const { hour, listen_count } of activity[name] ?? []) {
      const local = (day * 24 + hour + shift + 7 * 24) % (7 * 24);
      counts[Math.floor(local / 24)][local % 24] += listen_count;
    }
  });
  return counts;
};
