// How a track sounds on a shared device, as mpv's filters.

export const BAND_FILTERS = {
  peak: 'equalizer',
  'low-shelf': 'lowshelf',
  'high-shelf': 'highshelf',
  'low-pass': 'lowpass',
  'high-pass': 'highpass',
  'band-pass': 'bandpass',
  notch: 'bandreject',
  'all-pass': 'allpass',
} as const;

export interface Band {
  type: keyof typeof BAND_FILTERS;
  /** In Hz. */
  frequency: number;
  q: number;
  /** In dB, for a peak and the shelves. */
  gain?: number;
}

/** How the app that controls the player has its sound; a shared device only. */
export interface Sound {
  replayGain: boolean;
  /** From -1, left, to 1, right. */
  balance?: number;
  /** Left out when it is off. `preamp` in dB. */
  equalizer?: { preamp: number; bands: Band[] };
}

const between = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && value >= min && value <= max;

/** Whether all of it is within the limits: a wrong number here is loud. */
export function isSound(sound: Sound): boolean {
  const { balance = 0, equalizer } = sound;
  return (
    between(balance, -1, 1) &&
    (!equalizer ||
      (between(equalizer.preamp, -30, 0) &&
        Array.isArray(equalizer.bands) &&
        equalizer.bands.length <= 31 &&
        equalizer.bands.every(
          ({ type, frequency, q, gain = 0 }) =>
            Object.hasOwn(BAND_FILTERS, type) &&
            between(frequency, 10, 24_000) &&
            between(q, 0.1, 30) &&
            between(gain, -30, 30),
        )))
  );
}

/** What one track plays with. */
export interface Settings {
  /** In dB: ReplayGain and the preamp together. */
  gain: number;
  balance: number;
  bands: Band[];
}

export const PLAIN: Settings = { gain: 0, balance: 0, bands: [] };
/** In dB: where the sound fades to when the filters are made anew. */
const SILENCE = -90;

export const sameSettings = (a: Settings, b: Settings) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The same types of band: their values can change while they play. */
export const sameBands = (a: Band[], b: Band[]) =>
  a.length === b.length && a.every(({ type }, i) => type === b[i]!.type);

/**
 * One format, whatever the gain does: with another one mpv makes the equalizer
 * after it anew, without the values it got by command.
 */
const FORMAT = 'aformat=sample_fmts=dblp';

/** With an equalizer it is there at 0 dB too, for that same reason. */
const volume = ({ gain, bands }: Settings) =>
  gain || bands.length
    ? `@gain:lavfi=[volume=${gain.toFixed(2)}dB,${FORMAT}]`
    : '';

/**
 * From 0 to 1 in 50 ms, as a jump gives a click. `t` goes on from wherever the
 * track is: ld(0) keeps where the fade began. It is no number yet when mpv
 * makes the filter.
 */
const FADE =
  'st(0,if(ld(1),ld(0),t));st(1,not(isnan(t)));' +
  'st(2,if(ld(1),clip((t-ld(0))/0.05,0,1),0));';

const factor = (gain: number) => 10 ** (gain / 20);

/** In a straight line, for every sample: steps would be heard on their own. */
const volumeFade = (from: number, to: number) =>
  `@gain:lavfi=[aeval='${FADE}val(ch)*(${factor(from).toFixed(8)}+(${(factor(to) - factor(from)).toFixed(8)})*ld(2))':c=same,${FORMAT}]`;

/** The far side is turned down and the near one stays, as in the app. */
const sides = (balance: number) => {
  const far = Math.cos((Math.abs(balance) * Math.PI) / 2);
  return [balance > 0 ? far : 1, balance < 0 ? far : 1] as const;
};

/** Mono goes to both sides, as mpv does it; more channels become two. */
const balanced = (from: number, to: number) => {
  if (!from && !to) return '';
  const [left, right] = sides(to).map((end, i) => {
    const start = sides(from)[i]!;
    return start === end
      ? end.toFixed(6)
      : `(${start.toFixed(6)}+(${(end - start).toFixed(6)})*ld(2))`;
  });
  const fade = from === to ? '' : FADE;
  const mono = 'eq(nb_in_channels,1)';
  const level = `if(${mono},${Math.SQRT1_2.toFixed(6)},1)`;
  return `@balance:lavfi=[aformat=channel_layouts=mono|stereo,aeval='${fade}val(0)*${level}*${left}|${fade}val(if(${mono},0,1))*${level}*${right}':c=stereo]`;
};

/** A frequency from half the sample rate on is an error to the filters. */
const frequency = (band: Band, rate = 44_100) =>
  Math.min(band.frequency, rate * 0.49).toFixed(3);

const usesGain = ({ type }: Band) => /peak|shelf/.test(type);

/** The equalizer, with numbers for names: a command changes one band. */
export const equalizer = (bands: Band[], rate?: number) =>
  bands.length
    ? `@eq:lavfi=[${bands
        .map(
          (band, i) =>
            `${BAND_FILTERS[band.type]}@b${i}=f=${frequency(band, rate)}:t=q:w=${band.q}${usesGain(band) ? `:g=${band.gain ?? 0}` : ''}:r=f64`,
        )
        .join(',')}]`
    : '';

/** mpv's commands to give the bands of `equalizer()` other values. */
export function bandCommands(from: Band[], to: Band[], rate?: number) {
  const commands: string[][] = [];
  for (const [i, band] of to.entries()) {
    const before = from[i]!;
    const set = (name: string, was: string, is: string) => {
      if (was === is) return;
      const filter = `${BAND_FILTERS[band.type]}@b${i}`;
      commands.push(['af-command', 'eq', name, is, filter]);
    };
    set('f', frequency(before, rate), frequency(band, rate));
    set('w', `${before.q}`, `${band.q}`);
    if (usesGain(band)) set('g', `${before.gain ?? 0}`, `${band.gain ?? 0}`);
  }
  return commands;
}

const join = (...filters: string[]) => filters.filter(Boolean).join(',');

/** The filters for these settings; none when they change nothing. */
export const filters = (settings: Settings, rate?: number): string =>
  join(
    volume(settings),
    equalizer(settings.bands, rate),
    balanced(settings.balance, settings.balance),
  );

/**
 * The same, going from the gain and the balance of `from`. `eq` is the
 * equalizer as it was made: mpv keeps a filter that is the same as before,
 * with the sound that is in it.
 */
export const fading = (from: Settings, to: Settings, eq: string): string =>
  join(
    from.gain === to.gain ? volume(to) : volumeFade(from.gain, to.gain),
    eq,
    balanced(from.balance, to.balance),
  );

/** To silence, before the equalizer is made anew, and from it after that. */
export const silent = (settings: Settings): Settings => ({
  ...settings,
  gain: SILENCE,
});
