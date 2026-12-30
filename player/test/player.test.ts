import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Band, Sound } from '../src/filters.ts';
import { Player, type PlayerOptions } from '../src/player.ts';
import type { PlaybackState } from '../src/types.ts';
import { FakeLibrary, FakeMpv, settle, track } from './fakes.ts';

const make = (...tracks: ReturnType<typeof track>[]) => makeWith({}, ...tracks);

const makeWith = (
  options: Partial<PlayerOptions>,
  ...tracks: ReturnType<typeof track>[]
) => {
  const mpv = new FakeMpv();
  const library = new FakeLibrary(
    ...(tracks.length ? tracks : ['a', 'b', 'c', 'd'].map(id => track(id))),
  );
  const states: PlaybackState[] = [];
  const player = new Player({
    mpv,
    library,
    changed: state => states.push(state),
    startMs: 150,
    ...options,
  });
  const files = () =>
    mpv.list.map(({ url }) => url.replace(/^http:\/\/music\/|\.flac.*$/g, ''));
  return { mpv, library, player, states, files };
};

test('hands mpv the next track near the end only, and moves on with it', async () => {
  const { mpv, player, files } = make();
  await player.load('a', { next: ['b', 'c'] });
  mpv.at(100);
  await settle();
  assert.deepEqual(files(), ['a']);
  mpv.at(141);
  await settle();
  assert.deepEqual(files(), ['a', 'b']);
  mpv.end();
  assert.deepEqual(player.state(), {
    transport: 'playing',
    trackId: 'b',
    positionMs: 0,
    durationMs: 200_000,
  });
  mpv.at(150);
  await settle();
  assert.deepEqual(files(), ['b', 'c']);
  mpv.end();
  mpv.end();
  assert.deepEqual(player.state(), { transport: 'stopped' });
});

test('follows the whole playlist, also past the three next tracks', async () => {
  const { mpv, player, files } = make();
  await player.load('b', {
    next: ['c'],
    playlist: { trackIds: ['a', 'b', 'c', 'd'], index: 1 },
  });
  for (const next of ['c', 'd']) {
    mpv.at(190);
    await settle();
    assert.equal(files()[1], next);
    mpv.end();
  }
});

test('a changed playlist replaces the track that waits, not the one that plays', async () => {
  const { mpv, player, files } = make();
  await player.load('a', { next: ['b'] });
  mpv.at(190);
  await settle();
  await player.setUpcoming({ next: ['d', 'c'] });
  await settle();
  assert.deepEqual(files(), ['a', 'd']);
  // the same next track again changes nothing
  const { length } = mpv.commands;
  await player.setUpcoming({ next: ['d'] });
  assert.equal(mpv.commands.length, length);
  await player.setUpcoming({ next: [] });
  assert.deepEqual(files(), ['a']);
});

test('a playlist from before it moved on goes on from the track that plays', async () => {
  const { mpv, player, files } = make();
  await player.load('a', { next: ['b'] });
  mpv.at(190);
  await settle();
  mpv.end();
  await player.setUpcoming({
    playlist: { trackIds: ['a', 'b', 'd'], index: 0 },
  });
  mpv.at(190);
  await settle();
  assert.deepEqual(files(), ['b', 'd']);
});

test('tells how far the track has loaded, from its own start', async () => {
  const { mpv, player } = make(
    track('a', { start: 60, end: 90, durationMs: 30_000 }),
    track('b'),
  );
  const loaded = () => player.state().bufferedMs;
  await player.load('a', { next: ['b'] });
  assert.equal(loaded(), undefined);
  mpv.cachedTo(70);
  assert.equal(loaded(), 10_000);
  // mpv loads the whole file
  mpv.cachedTo(300);
  assert.equal(loaded(), 30_000);
  mpv.at(89);
  await settle();
  mpv.cachedTo(undefined);
  mpv.end();
  assert.equal(player.state().trackId, 'b');
  assert.equal(loaded(), undefined);
  mpv.cachedTo(199.8);
  assert.equal(loaded(), 200_000);
});

test('a track of a cue sheet counts from its own start', async () => {
  const { mpv, player } = make(
    track('a', { start: 60, end: 90, durationMs: 30_000 }),
  );
  await player.load('a', { positionMs: 5000 });
  assert.equal(mpv.list[0]?.options, 'start=65.000001000,end=90.000001000');
  mpv.at(70);
  assert.deepEqual(player.state(), {
    transport: 'playing',
    trackId: 'a',
    positionMs: 10_000,
    durationMs: 30_000,
  });
  await player.seek(20_000);
  assert.deepEqual(mpv.commands.at(-1), ['seek', 80, 'absolute+exact']);
});

test('loads without playing, plays and pauses', async () => {
  const { mpv, player } = make();
  await player.load('a', { autoplay: false });
  assert.equal(player.state().transport, 'paused');
  assert.ok(
    mpv.commands.findIndex(([, , value]) => value === true) <
      mpv.commands.findIndex(([name]) => name === 'loadfile'),
  );
  await player.play();
  assert.equal(player.state().transport, 'playing');
});

test('says that the device is in use', async () => {
  const { mpv, player } = make();
  mpv.plays = false;
  const loading = player.load('a');
  await settle();
  mpv.output = undefined;
  mpv.emit({
    event: 'log-message',
    prefix: 'ao/alsa',
    text: 'Playback open error: Device or resource busy\n',
  });
  mpv.emit({
    event: 'log-message',
    prefix: 'ao',
    text: "Failed to initialize audio driver 'alsa'\n",
  });
  mpv.emit({ event: 'playback-restart' });
  await assert.rejects(loading, {
    code: 'TARGET_UNAVAILABLE',
    message: 'The audio device is in use by another program.',
  });
  assert.deepEqual(player.state(), { transport: 'error' });
  mpv.plays = true;
  mpv.output = 'alsa';
  await player.load('a');
  assert.equal(player.state().transport, 'playing');
});

test('says on Windows too why the device does not open', async () => {
  for (const [text, message] of [
    ['Error activating device: AUDCLNT_E_DEVICE_IN_USE (0x8889000a)', /in use/],
    [
      'Error initializing device: AUDCLNT_E_EXCLUSIVE_MODE_NOT_ALLOWED',
      /allow it in the sound settings/,
    ],
    ["Failed to find device '{guid}'", /could not be opened/],
  ] as const) {
    const { mpv, player } = make();
    mpv.plays = false;
    mpv.output = undefined;
    const loading = player.load('a');
    await settle();
    mpv.emit({ event: 'log-message', prefix: 'ao/wasapi', text });
    mpv.emit({ event: 'playback-restart' });
    await assert.rejects(loading, { code: 'TARGET_UNAVAILABLE', message });
  }
});

test('plays on when mpv has the device in spite of an error', async () => {
  const { mpv, player } = make();
  mpv.plays = false;
  const loading = player.load('a');
  await settle();
  mpv.emit({
    event: 'log-message',
    prefix: 'ao/coreaudio_exclusive',
    text: 'failed to set hogmode',
  });
  mpv.emit({ event: 'playback-restart' });
  await loading;
  assert.equal(player.state().transport, 'playing');
});

test('talks to an mpv from before 0.38 as well', async () => {
  const { mpv, player } = make();
  mpv.version = 'mpv 0.37.0';
  await player.load('a');
  assert.equal(mpv.commands.find(([name]) => name === 'loadfile')?.length, 4);
});

test('a track that breaks off goes on where it was, with a new address', async () => {
  const { mpv, player } = make();
  await player.load('a', { next: ['b'] });
  mpv.at(100);
  mpv.end('error', 'loading failed');
  await settle();
  assert.match(mpv.list[0]!.url, /\?2$/);
  assert.equal(mpv.list[0]!.options, 'start=100.000001000');
  mpv.end('error', 'loading failed');
  await settle();
  mpv.end('error', 'loading failed');
  await settle();
  assert.deepEqual(player.state(), { transport: 'error' });
});

test('refuses a track that is not in the collection, and one after it is no problem', async () => {
  const { mpv, player } = make(track('a'));
  await assert.rejects(player.load('x'), { code: 'MEDIA_NOT_FOUND' });
  await player.load('a', { next: ['x'] });
  mpv.at(190);
  await settle();
  mpv.end();
  assert.deepEqual(player.state(), { transport: 'stopped' });
});

test('goes on when a track ends while the next one is on its way', async () => {
  const { mpv, player } = make();
  // known to mpv only after the first one is over
  await player.load('a', { next: ['b'] });
  mpv.at(199);
  mpv.end();
  await settle();
  assert.equal(player.state().trackId, 'b');
  assert.equal(player.state().transport, 'playing');
  assert.equal(
    mpv.commands.filter(
      ([name, url]) =>
        name === 'loadfile' && /b/.test(String(url).split('/').at(-1)!),
    ).length,
    1,
    'once',
  );
  mpv.end();
  await settle();
  assert.deepEqual(player.state(), { transport: 'stopped' });
});

test('hears of a device in use also when mpv says it late', async () => {
  const { mpv, player } = make();
  mpv.output = undefined;
  const loading = player.load('a');
  await settle();
  mpv.emit({
    event: 'log-message',
    prefix: 'ao/alsa',
    text: 'Playback open error: Device or resource busy',
  });
  await assert.rejects(loading, { message: /in use/ });
});

const volume = (dB: string) =>
  `@gain:lavfi=[volume=${dB}dB,aformat=sample_fmts=dblp]`;
const gain = (dB: string) => `af=%${volume(dB).length}%${volume(dB)}`;
const album = (id: string, trackGain: number) =>
  track(id, { album: 'x', albumGain: -7, trackGain });

test('with ReplayGain, an album plays at its album gain to the last track', async () => {
  const { mpv, player } = makeWith(
    { shared: true },
    album('a', -5),
    album('b', -9),
  );
  await player.load('a', { next: ['b'] });
  mpv.at(190);
  await settle();
  assert.deepEqual(
    mpv.list.map(({ options }) => options),
    [gain('-7.00'), gain('-7.00')],
  );
  mpv.end();
  await player.setUpcoming({ next: [] });
  await player.load('b');
  assert.equal(mpv.list[0]?.options, gain('-7.00'));
});

test('with ReplayGain, other tracks play at their own, never louder', async () => {
  const { mpv, player } = makeWith(
    { shared: true },
    album('a', -5),
    track('b', { album: 'y', trackGain: 3 }),
    track('c', { album: 'z' }),
  );
  const playlist = (index: number) => ({
    playlist: { trackIds: ['a', 'b', 'c'], index },
  });
  const options: (string | undefined)[] = [];
  for (const [index, id] of ['a', 'b', 'c'].entries()) {
    await player.load(id, playlist(index));
    options.push(mpv.list[0]?.options);
  }
  assert.deepEqual(options, [gain('-5.00'), '', gain('-11.00')]);
});

test('without it, a track is left as it is', async () => {
  const { mpv, player } = make(album('a', -5));
  await player.load('a');
  assert.equal(mpv.list[0]?.options, '');
});

test('follows the ReplayGain of the app, also while it plays', async () => {
  const { mpv, player } = makeWith(
    { shared: true },
    album('a', -5),
    track('b', { album: 'y', trackGain: -3 }),
    track('c', { album: 'z' }),
  );
  const filters = () =>
    mpv.commands
      .filter(([, name]) => name === 'file-local-options/af')
      .map(([, , value]) => String(value));
  const options = () => mpv.list.map(({ options }) => options);
  await player.load('a', { next: ['b', 'c'], sound: { replayGain: false } });
  mpv.at(150);
  await settle();
  assert.deepEqual(options(), ['', '']);

  await player.setSound({ replayGain: true });
  await settle();
  assert.match(filters().at(-1)!, /\(1\.0+\+\(-0\.43765867\)\*/);
  assert.deepEqual(options(), ['', gain('-3.00')], 'the next one has it too');
  await player.setSound({ replayGain: true });
  assert.equal(filters().length, 1, 'the same again changes nothing');

  // a seek does not fade again
  await player.seek(197_000);
  assert.equal(filters().at(-1), volume('-5.00'));
  mpv.at(197);

  // too late for the next one: it changes once it plays
  await player.setSound({ replayGain: false });
  await settle();
  assert.deepEqual(options(), ['', gain('-3.00')]);
  mpv.end();
  await settle();
  assert.match(filters().at(-1)!, /\(0\.70794578\+\(0\.29205422\)/);

  // an app that does not say it
  await player.load('c');
  assert.deepEqual(options(), [gain('-11.00')]);
});

test('keeps the sound when the next track comes late', async () => {
  const { mpv, player } = makeWith({ shared: true });
  await player.load('a', { next: ['b'], sound: { replayGain: false } });
  mpv.end();
  await settle();
  assert.equal(player.state().trackId, 'b');
  assert.equal(mpv.list[0]?.options, '');
});

test('a device of its own is never touched', async () => {
  const { mpv, player } = make(album('a', -5));
  await player.load('a', { sound: { replayGain: true } });
  const { length } = mpv.commands;
  await player.setSound({ replayGain: true });
  assert.equal(mpv.commands.length, length);
  assert.equal(mpv.list[0]?.options, '');
});

test('plays with the equalizer and the balance of the app', async () => {
  const { mpv, player } = makeWith(
    { shared: true },
    track('a', { trackGain: -4, sampleRate: 32_000 }),
    track('b', { trackGain: -4 }),
  );
  const commands = () => mpv.commands.splice(0).map(each => each.join(' '));
  const sound = (more: Partial<Band>): Sound => ({
    replayGain: true,
    equalizer: {
      preamp: -6,
      bands: [{ type: 'peak', frequency: 20_000, q: 1, gain: 3, ...more }],
    },
  });
  await player.load('a', { next: ['b'], sound: sound({}) });
  // never at half the sample rate or over: mpv would refuse it
  const filters =
    '@gain:lavfi=[volume=-10.00dB,aformat=sample_fmts=dblp],@eq:lavfi=[equalizer@b0=f=15680.000:t=q:w=1:g=3:r=f64]';
  assert.ok(
    commands().some(each => each.endsWith(`af=%${filters.length}%${filters}`)),
  );

  // a value changes in place, and the filter keeps the sound that is in it
  await player.setSound(sound({ gain: 5 }));
  const changed = commands();
  assert.match(changed[0]!, /@eq:lavfi=\[equalizer@b0=.*:g=3:/);
  assert.equal(changed[1], 'af-command eq g 5 equalizer@b0');
  // a seek begins with the newest values
  await player.seek(1000);
  assert.match(commands()[0]!, /:g=5:/);

  // another type of band: by way of silence
  await player.setSound(sound({ type: 'notch' }));
  const swapped = commands();
  assert.equal(swapped.length, 2);
  assert.match(swapped[0]!, /equalizer@b0/);
  assert.match(swapped[1]!, /bandreject@b0/);
});

const ALONE = { device: 'hw' };
const SHARED = { device: 'mix', shared: true };
const switching = () => {
  const states: PlaybackState[] = [];
  const mpv = new FakeMpv();
  const player = new Player({
    mpv,
    library: new FakeLibrary(
      track('a', { trackGain: -4 }),
      track('b', { trackGain: -4 }),
    ),
    changed: state => states.push(state),
    busyMs: 60,
    retryMs: 5,
  });
  return { mpv, player, states };
};

test('goes on where it was when the device is shared, and has it alone again', async () => {
  const { mpv, player, states } = switching();
  await player.load('a', { next: ['b'] });
  mpv.at(42);
  states.length = 0;
  assert.equal(await player.switchTo(SHARED, ALONE), undefined);
  assert.deepEqual(mpv.targets, [SHARED]);
  assert.match(mpv.list[0]!.options, /start=42\.0.*volume=-4\.00dB/);
  assert.deepEqual(
    new Set(states.map(({ transport }) => transport)),
    new Set(['transitioning', 'playing']),
    'never stopped, which would end it for the app',
  );
  assert.ok(states.every(({ trackId }) => trackId === 'a'));

  // the mixer lets go of the device after a moment
  mpv.busy = 3;
  await player.pause();
  assert.equal(await player.switchTo(ALONE, SHARED), undefined);
  assert.equal(player.state().transport, 'paused');
  assert.doesNotMatch(mpv.list[0]!.options, /af=/, 'bit for bit');
  await player.play();
  // and the next track is still the next one
  mpv.at(195);
  await settle();
  assert.match(mpv.list[1]!.url, /\/b\.flac/);
});

test('goes back when the device stays in use, and says so', async () => {
  const { mpv, player } = switching();
  await player.switchTo(SHARED, ALONE);
  await player.load('a', { positionMs: 5000 });
  const { retarget } = mpv;
  mpv.retarget = async target => {
    mpv.busy = target.shared ? 0 : Infinity;
    await retarget.call(mpv, target);
  };
  assert.match((await player.switchTo(ALONE, SHARED))!, /in use/);
  assert.deepEqual(mpv.targets, [SHARED, ALONE, SHARED]);
  assert.equal(player.state().transport, 'playing');
  assert.equal(player.state().positionMs, 5000);
  assert.match(mpv.list[0]!.options, /volume=-4/);
});

test('does what is asked while the device opens', async () => {
  const { mpv, player } = switching();
  await player.load('a');
  mpv.busy = 4;
  const first = player.switchTo(SHARED, ALONE);
  await player.pause();
  await player.seek(90_000);
  assert.equal(player.state().positionMs, 90_000);
  await first;
  assert.equal(player.state().transport, 'paused');
  assert.equal(player.state().positionMs, 90_000);

  mpv.busy = 4;
  const second = player.switchTo(ALONE, SHARED);
  await settle();
  await player.load('b');
  await second;
  assert.equal(player.state().trackId, 'b');
  assert.equal(player.state().positionMs, 0);

  mpv.busy = 4;
  const third = player.switchTo(SHARED, ALONE);
  await player.stop();
  assert.equal(await third, undefined);
  await settle();
  assert.equal(player.state().transport, 'stopped');
});

test('switches the device while nothing plays', async () => {
  const { mpv, player } = switching();
  await player.switchTo(SHARED, ALONE);
  assert.deepEqual(mpv.targets, [SHARED]);
  assert.equal(player.state().transport, 'stopped');
  assert.equal(player.loaded, false);
});
