/**
 * Takes the screenshots in the plugins' READMEs, in a running JSMusicDB:
 *
 *   pnpm screenshots                 every plugin
 *   pnpm screenshots aurora lyrics   some of them
 *
 * Each plugin says what to take in its own screenshots.mjs, which stays out
 * of its zip. The plugins are loaded from this checkout with loadPlugin(), so
 * the screenshots show the code as it is here, not what the server has.
 *
 * It needs, next to this repository (or at --jsmusicdb):
 * - a JSMusicDB checkout with `pnpm install` done, whose dev server runs
 *   (`pnpm start`, or --url);
 * - its screenshot profile, signed in: `pnpm screenshots --login` there.
 *
 * The screenshots come out the same every time they are taken:
 * - JSMusicDB's screenshot mocks give the same date, the same Last.fm and
 *   ListenBrainz data, and scrobble nothing;
 * - the track is held at 1:00;
 * - the visualizers hear a made-up song instead of the music, and draw the
 *   same frames of it every time: see screenshots-page.mjs;
 * - a plugin's own mocks stand in for the services it asks, and its storage
 *   starts with only what its screenshots.mjs puts in.
 * What stays real is the collection on the server, with its album art.
 *
 * It works on a copy of the profile: nothing it changes, such as settings or
 * plugin storage, is kept.
 *
 * The images go to docs/screenshots/{name}-{light|dark}[-xs].webp: 1920×1040
 * and, with -xs, 824×1830 (412×915 at twice the pixels), below the app's 576px breakpoint. A shot with an
 * animation also gives {name}-{light|dark}[-xs]-animated.webp, at half that
 * size, of what happens after the still: for a visualizer, the next frames of
 * the made-up song, the same every time; for any other page, what it shows in
 * real time once the track plays on, which can differ a little from run to
 * run. Those need ffmpeg; --no-animations takes only the stills.
 *
 * A plugin's screenshots.mjs exports, as default:
 *
 *   {
 *     storage: { key: value },   // put in the plugin's storage first
 *     mocks: [{ url, json, status }], // answers to fetch(), instead of the
 *                                // network, for URLs that hold `url`, or
 *                                // every one of the strings in it
 *     setup: async context => {}, // once, before its shots, in the wide
 *                                // layout, where every button shows
 *     teardown: async context => {}, // once, after them, the same way
 *     shots: [{
 *       name,                    // the file name, without theme and size
 *       route,                   // an address, or 'album' or 'artist': the
 *                                // album that plays and its artist
 *       visualizer,              // instead of route: one of the plugin's
 *                                // visualizers on Now playing
 *       sizes,                   // ['wide', 'narrow'] (the default), or one
 *       byHand,                  // true: this script leaves it alone
 *       settings,                // app settings for this shot
 *       pluginSettings,          // { plugin: { key: value } } for this shot
 *       settle,                  // ms to wait before taking it (1500); for
 *                                // a visualizer, ms of the song it draws
 *                                // (3000)
 *       animation: { duration }, // an animated WebP too, of `duration`
 *                                // ms; for a visualizer 4000, or null
 *       prepare: async context => {}, // after the page opened
 *       cleanup: async context => {}, // after it was taken
 *     }],
 *   }
 *
 * The context: { page, theme, size, routes, navigate, click, openEqualizer,
 * openLink, sleep, log }. openLink(id) opens the form in Preferences ›
 * Accounts that links an account to a service. click(name) clicks the visible button, link or row with
 * that label, title or text, through shadow roots.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import {
  allowedExtensions,
  pluginFolders,
  pluginsDir,
  root,
} from './plugins.mjs';
import { replayable } from './screenshots-page.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  allowNegative: true, // --no-animations
  options: {
    url: { type: 'string', default: 'http://localhost:5173' },
    jsmusicdb: { type: 'string', default: path.join(root, '..', 'JSMusicDB') },
    output: {
      type: 'string',
      default: path.join(root, 'docs', 'screenshots'),
    },
    // what plays: an album by its name, and the track to start at
    album: { type: 'string', default: 'Aspiral' },
    artist: { type: 'string', default: 'Epica' },
    track: { type: 'string', default: 'Arcana' },
    chrome: { type: 'string', default: process.env.CHROME_PATH },
    animations: { type: 'boolean', default: true },
    // wide or narrow, to take only the screenshots of that size
    size: { type: 'string' },
    ffmpeg: { type: 'string', default: process.env.FFMPEG_PATH ?? 'ffmpeg' },
  },
});

const fail = message => {
  console.error(message);
  process.exit(1);
};

// --- what to take ------------------------------------------------------------

const SCREENSHOTS = 'screenshots.mjs';
// Every plugin of this repository runs, whichever are taken: each adds to
// what the app shows, such as buttons on Now playing, so a screenshot comes
// out the same however many others are taken with it.
const everyPlugin = [];
for (const folder of await pluginFolders()) {
  const file = path.join(pluginsDir, folder, SCREENSHOTS);
  const config = existsSync(file)
    ? (await import(pathToFileURL(file).href)).default
    : { shots: [] };
  const shots = config.shots.filter(({ byHand }) => !byHand);
  everyPlugin.push({ id: folder, ...config, shots });
}
const wanted = (await pluginFolders(positionals)).filter(folder => {
  const known = everyPlugin.some(({ id }) => id === folder);
  if (!known) fail(`No plugin in plugins/${folder}`);
  return true;
});
const plugins = everyPlugin.filter(
  ({ id, shots }) => wanted.includes(id) && shots.length,
);
for (const folder of positionals) {
  if (!plugins.some(({ id }) => id === folder)) {
    fail(`plugins/${folder} has no ${SCREENSHOTS} with shots`);
  }
}
if (!plugins.length) fail(`No plugin has a ${SCREENSHOTS}`);

const VIEWPORTS = {
  wide: { width: 1920, height: 1040, deviceScaleFactor: 1, suffix: '' },
  // 20:9 and twice the pixels, as phones have: 824×1830 in the end
  narrow: { width: 412, height: 915, deviceScaleFactor: 2, suffix: '-xs' },
};
const THEMES = ['light', 'dark'];

if (options.size && !VIEWPORTS[options.size]) fail('--size is wide or narrow');
const isWantedSize = size => !options.size || size === options.size;

/** A shot with its defaults filled in, and only the sizes asked for. */
const shotOf = (plugin, shot) => {
  const all = withDefaults(plugin, shot);
  const filled = { ...all, sizes: all.sizes.filter(isWantedSize) };
  return options.animations ? filled : { ...filled, animation: undefined };
};
const withDefaults = (plugin, shot) => {
  if (!shot.visualizer) {
    return { sizes: ['wide', 'narrow'], ...shot };
  }
  return {
    route: '/playing',
    sizes: ['wide'],
    settle: 3000,
    animation: { duration: 4000 },
    ...shot,
    settings: {
      visual: true,
      smallArt: false,
      visualizer: `${plugin.id}/${shot.visualizer}`,
      ...shot.settings,
    },
  };
};

// --- JSMusicDB ----------------------------------------------------------------

const jsmusicdb = path.resolve(options.jsmusicdb);
const PROFILE = path.join(jsmusicdb, '.screenshots-profile');
const MOCKS = path.join(jsmusicdb, 'scripts', 'screenshots-mocks.mjs');
if (!existsSync(MOCKS)) {
  fail(`No JSMusicDB checkout at ${jsmusicdb}: pass --jsmusicdb <path>`);
}
if (!existsSync(PROFILE)) {
  fail(`Not signed in: run "pnpm screenshots --login" in ${jsmusicdb} first`);
}
let puppeteer;
try {
  const require = createRequire(path.join(jsmusicdb, 'package.json'));
  ({ default: puppeteer } = await import(
    pathToFileURL(require.resolve('puppeteer-core')).href
  ));
} catch {
  fail(`No puppeteer-core in ${jsmusicdb}: run "pnpm install" there`);
}
const { clearCachedListens, installMocks, sinceMockedCall } = await import(
  pathToFileURL(MOCKS).href
);

const executablePath = [
  options.chrome,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(file => file && existsSync(file));
if (!executablePath) fail('Chrome not found: pass --chrome <path>');

const run = promisify(execFile);
const animates = plugin =>
  plugin.shots.some(shot => shotOf(plugin, shot).animation);
if (plugins.some(animates)) {
  try {
    await run(options.ffmpeg, ['-version']);
  } catch {
    fail(
      'ffmpeg not found, for the animations: pass --ffmpeg <path>, or --no-animations',
    );
  }
}

try {
  await fetch(options.url);
} catch {
  fail(`${options.url} is not reachable: start JSMusicDB with "pnpm start"`);
}

// --- the plugins, served from this checkout ------------------------------------

const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown',
};
const server = createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Cache-Control', 'no-store');
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = path.join(pluginsDir, decodeURIComponent(pathname));
  const extension = path.extname(file).toLowerCase();
  if (
    !file.startsWith(pluginsDir + path.sep) ||
    !allowedExtensions.has(extension)
  ) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extension] }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const pluginBase = `http://127.0.0.1:${server.address().port}`;

// --- the browser ----------------------------------------------------------------

const started = Date.now();
const log = message => {
  const elapsed = ((Date.now() - started) / 1000).toFixed(1).padStart(6);
  console.log(`[${elapsed}s] ${message}`);
};
const sleep = ms => new Promise(done => setTimeout(done, ms));

/**
 * Renews the session in the profile itself, when it ends within half a day. A
 * refresh token works once: used in the copy, which goes, it would leave the
 * profile with a used one, and signed out the next time.
 */
const renewSession = async () => {
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    userDataDir: PROFILE,
  });
  try {
    const page = await browser.newPage();
    // the storage of the app, without the app
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on('request', request =>
      request.isNavigationRequest()
        ? request.respond({ contentType: 'text/html', body: '' })
        : request.continue(),
    );
    await page.goto(options.url);
    return await page.evaluate(async () => {
      const result = request =>
        new Promise((done, failed) => {
          request.onsuccess = () => done(request.result);
          request.onerror = () => failed(request.error);
        });
      const opening = indexedDB.open('keyval-store');
      opening.onupgradeneeded = () =>
        opening.result.createObjectStore('keyval');
      const db = await result(opening);
      const store = mode =>
        db.transaction('keyval', mode).objectStore('keyval');
      const read = key => result(store('readonly').get(key));
      const jwt = await read('jwt');
      const refreshToken = await read('refresh-token');
      const server = await read('server');
      if (!jwt || !refreshToken || !server) return 'not signed in';
      const payload = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const left = JSON.parse(atob(payload)).exp * 1000 - Date.now();
      if (left > 12 * 60 * 60 * 1000) return 'still valid';
      const response = await fetch(`${server}/refresh-token`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) return `not renewed: ${response.status}`;
      const tokens = await response.json();
      const keyval = store('readwrite');
      keyval.put(tokens.jwt, 'jwt');
      await result(keyval.put(tokens.refreshToken, 'refresh-token'));
      return 'renewed';
    });
  } finally {
    await browser.close();
  }
};
log(`The session of the profile: ${await renewSession()}`);

const profile = await mkdtemp(path.join(tmpdir(), 'jsmusicdb-screenshots-'));
await cp(PROFILE, profile, {
  recursive: true,
  filter: source => !path.basename(source).startsWith('Singleton'),
});

log(`Launching ${executablePath}`);
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  userDataDir: profile,
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1040 });

await installMocks(page, { album: options.album });
// after the mocks, so its sound is the one the analysers give
await page.evaluateOnNewDocument(replayable);
// the player's audio element, for the page's own scripts below
await page.evaluateOnNewDocument(() => {
  window.playerAudio = () =>
    document
      .querySelector('lit-musicdb')
      ?.shadowRoot?.querySelector('lit-player')
      ?.shadowRoot?.querySelector('audio');
});

// the plugins' own mocks: answers to fetch() instead of the network
const mocks = everyPlugin.flatMap(({ mocks = [] }) => mocks);
// The server has no plugins: a custom element of one that is installed there
// would stay in the place of the one from this checkout.
mocks.push({ url: '/api/plugins', json: { plugins: [], canManage: true } });
if (mocks.length) {
  await page.evaluateOnNewDocument(mocks => {
    const fetchNow = window.fetch;
    window.fetch = (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const mock = mocks.find(mock =>
        [mock.url].flat().every(part => url.includes(part)),
      );
      if (!mock) return fetchNow(input, init);
      return Promise.resolve(
        new Response(JSON.stringify(mock.json ?? null), {
          status: mock.status ?? 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    };
  }, mocks);
}

const waitForApp = () =>
  page.waitForFunction(
    () => {
      const app = document.querySelector('lit-musicdb')?.shadowRoot;
      return (
        app &&
        !app.querySelector('.loading-wrapper:not([hidden])') &&
        app.querySelector('view-switcher, mp3stream-login')
      );
    },
    { timeout: 60000 },
  );

const signedIn = () =>
  page.evaluate(
    () =>
      new Promise(done => {
        const request = indexedDB.open('keyval-store');
        request.onupgradeneeded = () =>
          request.result.createObjectStore('keyval');
        request.onsuccess = () => {
          const jwt = request.result
            .transaction('keyval')
            .objectStore('keyval')
            .get('jwt');
          jwt.onsuccess = () => done(!!jwt.result);
          jwt.onerror = () => done(false);
        };
        request.onerror = () => done(false);
      }),
  );

/** Links made-up accounts in this copy of the profile: pages show the name. */
const inventAccounts = () =>
  page.evaluate(
    () =>
      new Promise((done, failed) => {
        const request = indexedDB.open('keyval-store');
        request.onerror = () => failed(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction('keyval', 'readwrite');
          transaction.objectStore('keyval').put(
            {
              lastfm: {
                name: 'Last.fm',
                user: 'demo',
                data: { sessionKey: 'demo' },
              },
              listenbrainz: {
                name: 'ListenBrainz',
                user: 'demo',
                data: { token: 'demo' },
              },
            },
            'scrobble-accounts',
          );
          transaction.oncomplete = () => done();
          transaction.onerror = () => failed(transaction.error);
        };
      }),
  );

/** Empties the plugins' storage, then puts in what they ask for. */
const fillStorage = items =>
  page.evaluate(
    items =>
      new Promise((done, failed) => {
        const request = indexedDB.open('jsmusicdb-plugin-storage');
        request.onupgradeneeded = () =>
          request.result.createObjectStore('storage');
        request.onerror = () => failed(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction(
            'storage',
            'readwrite',
          );
          const store = transaction.objectStore('storage');
          const keys = store.getAllKeys();
          keys.onsuccess = () => {
            const prefixes = Object.keys(items).map(id => `${id}\u0000`);
            for (const key of keys.result) {
              if (prefixes.some(prefix => String(key).startsWith(prefix))) {
                store.delete(key);
              }
            }
            for (const [id, values] of Object.entries(items)) {
              for (const [key, value] of Object.entries(values)) {
                store.put(value, `${id}\u0000${key}`);
              }
            }
          };
          transaction.oncomplete = () => done();
          transaction.onerror = () => failed(transaction.error);
        };
      }),
    items,
  );

const setSetting = (setting, value) =>
  page.evaluate(
    (setting, value) =>
      document.querySelector('lit-musicdb').settings.set(setting, value),
    setting,
    value,
  );

// --- getting around ---------------------------------------------------------------

// The requests a page waits on, leaving out streams that never end.
const STREAMS = new Set(['media', 'eventsource', 'websocket']);
const pending = new Set();
page.on('request', request => {
  if (!STREAMS.has(request.resourceType())) pending.add(request);
});
for (const done of ['requestfinished', 'requestfailed']) {
  page.on(done, request => pending.delete(request));
}
const networkIdle = async ({ idle = 500, timeout = 8000 } = {}) => {
  const end = Date.now() + timeout;
  let quietSince = Date.now();
  while (Date.now() < end) {
    if (pending.size) quietSince = Date.now();
    else if (
      Date.now() - quietSince >= idle &&
      (await sinceMockedCall(page)) >= idle
    ) {
      return;
    }
    await sleep(50);
  }
};

const navigate = async (to, { settle = true } = {}) => {
  pending.clear();
  await page.evaluate(to => {
    history.pushState({ path: to }, '', to);
    dispatchEvent(new PopStateEvent('popstate', { state: { path: to } }));
  }, to);
  if (settle) await networkIdle();
};

/** Clicks the visible element named `name`, through every shadow root. */
const click = async (
  name,
  selector = 'button, [role=button], [role=menuitem], [role=switch], a, app-link, li, .row',
) => {
  const element = await page
    .waitForFunction(
      (name, selector) => {
        const found = [];
        const walk = root => {
          for (const element of root.querySelectorAll('*')) {
            // the plugins are in groups, which are closed at first
            if (
              element.getRootNode().host?.matches('plugins-preferences') &&
              element.localName === 'details'
            ) {
              element.open = true;
            }
            if (element.matches(selector)) found.push(element);
            if (element.shadowRoot) walk(element.shadowRoot);
          }
        };
        walk(document);
        const labels = element =>
          [
            element.getAttribute('aria-label'),
            element.getAttribute('title'),
            element.textContent,
          ]
            .filter(Boolean)
            .map(label => label.replace(/\s+/g, ' ').trim());
        return found.find(element => {
          const { width, height } = element.getBoundingClientRect();
          return (
            width > 0 &&
            height > 0 &&
            labels(element).some(
              label => label === name || label.startsWith(`${name} `),
            )
          );
        });
      },
      { timeout: 15000 },
      name,
      selector,
    )
    .catch(() => {
      throw new Error(`Nothing named "${name}" to click`);
    });
  await element.evaluate(element => element.click());
};

/** Opens the Equalizer page of Preferences › Playback. */
const openEqualizer = async () => {
  const row = await page.waitForSelector(
    '>>> equalizer-preferences >>> .equalizer-row',
    { timeout: 10000 },
  );
  await row.evaluate(element => element.click());
  await page.waitForSelector('>>> equalizer-preferences >>> .graph', {
    timeout: 10000,
  });
};

/** Opens the form that links an account, also when one is linked. */
const openLink = async id => {
  const accounts = await page.waitForSelector(
    '>>> preferences-dialog >>> accounts-preferences',
    { timeout: 10000 },
  );
  await accounts.evaluate((element, id) => {
    const row = element.renderRoot.querySelector(`[data-service="${id}"]`);
    const name = row.closest('.row').querySelector('.row-title').textContent;
    element._open(id, name.trim());
  }, id);
  await page.waitForSelector('>>> accounts-preferences >>> form');
};

/** Closes every open dialog, menu and the search bar. */
const closeOverlays = () =>
  page.evaluate(() => {
    const walk = root => {
      for (const element of root.querySelectorAll('*')) {
        if (element.localName === 'dialog' && element.open) element.close();
        if (element.matches(':popover-open')) element.hidePopover();
        if (element.shadowRoot) walk(element.shadowRoot);
      }
    };
    walk(document);
    document.querySelector('lit-musicdb').navigation.requestSearch('close');
  });

// --- what plays -----------------------------------------------------------------

const same = (a = '', b = '') =>
  a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;

const findAlbum = async () => {
  log(`Searching for "${options.album}" by ${options.artist}`);
  await page.waitForFunction(
    () =>
      document
        .querySelector('lit-musicdb')
        ?.shadowRoot?.querySelector('#outlet > *'),
    { timeout: 30000 },
  );
  for (let attempt = 1; attempt <= 3; attempt++) {
    await navigate('/', { settle: false });
    await navigate(`/search/${encodeURIComponent(options.album)}`);
    const results = await page
      .waitForFunction(
        () => {
          const links = document
            .querySelector('lit-musicdb')
            ?.shadowRoot?.querySelector('search-nav')
            ?.shadowRoot?.querySelectorAll('app-link[href*="/album/"]');
          return links?.length
            ? [...links].map(link => [
                link.getAttribute('href'),
                link.querySelector('.album')?.textContent ?? '',
                link.querySelector('album-art')?.getAttribute('artist') ?? '',
              ])
            : false;
        },
        { timeout: 10000 },
      )
      .then(handle => handle.jsonValue())
      .catch(() => []);
    const match = results.find(
      ([, album, artist]) =>
        same(album, options.album) && same(artist, options.artist),
    );
    if (match) return decodeURI(match[0]);
  }
  throw new Error(
    `"${options.album}" by ${options.artist} is not in the library: pass --album and --artist`,
  );
};

const playingTitle = () =>
  page.evaluate(
    () =>
      document
        .querySelector('lit-musicdb')
        ?.shadowRoot?.querySelector('lit-player')?.track?.title,
  );

const play = async album => {
  log(`Playing "${options.track}" from ${album}`);
  await navigate(album);
  await page.waitForSelector('>>> track-in-list', { timeout: 30000 });
  let row;
  for (const track of await page.$$('>>> track-in-list')) {
    const title = await track.evaluate(element => element.track?.title);
    if (same(title, options.track)) row = track;
  }
  if (!row) throw new Error(`No "${options.track}" on ${album}: pass --track`);
  await row.evaluate(element => element.click());
  const start = Date.now();
  let clickedAgain = false;
  for (;;) {
    const time = await page.evaluate(() => {
      const audio = window.playerAudio();
      return audio && !audio.paused ? audio.currentTime : 0;
    });
    const ours = same(await playingTitle(), options.track);
    if (ours && time > 3) return;
    // a resumed playlist may play another track first
    if (!ours && !clickedAgain && Date.now() - start > 10000) {
      await row.evaluate(element => element.click());
      clickedAgain = true;
    }
    if (Date.now() - start > 45000) {
      throw new Error('The music did not start within 45s');
    }
    await sleep(500);
  }
};

// Holds the track at one minute, so the time and the progress are the same
// in every run. At speed 0 the app still shows it as playing.
const pinPlayback = () =>
  page.evaluate(async () => {
    const element = window.playerAudio();
    if (!element || element.paused || !Number.isFinite(element.duration))
      return;
    const next = type =>
      new Promise(done => {
        element.addEventListener(type, done, { once: true });
        setTimeout(done, 5000);
      });
    element.playbackRate = 0;
    const at = Math.min(60, element.duration / 4);
    // the app draws the progress once a second: by way of another second, it
    // draws this one too
    for (const time of [at / 2, at]) {
      const seeked = next('seeked');
      element.currentTime = time;
      await seeked;
      element.dispatchEvent(new Event('timeupdate'));
    }
    // timers, not frames: those may be held back
    await new Promise(done => setTimeout(done, 100));
  });

// Ends transitions, and holds what keeps moving at its first frame.
const settleAnimations = () =>
  page.evaluate(async () => {
    const animationsIn = root => [
      ...root.getAnimations(),
      ...[...root.querySelectorAll('*')].flatMap(({ shadowRoot }) =>
        shadowRoot ? animationsIn(shadowRoot) : [],
      ),
    ];
    window.heldAnimations = [];
    let quietFrames = 0;
    for (let frame = 0; frame < 60 && quietFrames < 5; frame++) {
      const running = animationsIn(document).filter(
        ({ playState, timeline }) =>
          playState === 'running' && timeline instanceof DocumentTimeline,
      );
      quietFrames = running.length ? 0 : quietFrames + 1;
      for (const animation of running) {
        if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
          animation.finish();
        } else {
          animation.pause();
          animation.currentTime = 0;
          window.heldAnimations.push(animation);
        }
      }
      await new Promise(done => setTimeout(done, 16));
    }
  });

const release = () =>
  page.evaluate(() => {
    const element = window.playerAudio();
    if (element) element.playbackRate = 1;
    for (const animation of window.heldAnimations ?? []) animation.play();
  });

// --- taking them --------------------------------------------------------------------

const FRAME_MS = 1000 / 60;

const total = plugins.reduce(
  (sum, plugin) =>
    sum +
    plugin.shots
      .map(shot => shotOf(plugin, shot))
      .reduce((count, shot) => count + shot.sizes.length * THEMES.length, 0),
  0,
);
let count = 0;

/** Until a plugin's page shows something: it loads a module of its own. */
const pluginPageShown = route =>
  page
    .waitForFunction(
      () => {
        const find = root => {
          for (const element of root.querySelectorAll('*')) {
            if (element.localName === 'plugin-page') return element;
            const found = element.shadowRoot && find(element.shadowRoot);
            if (found) return found;
          }
        };
        const shown = find(document)?.shadowRoot?.firstElementChild;
        return shown?.shadowRoot?.textContent.trim() && shown.offsetHeight > 0;
      },
      { timeout: 15000 },
    )
    .catch(() => {
      throw new Error(`The plugin's page ${route} stays empty`);
    });

const takeShot = async (shot, theme, size, routes) => {
  const viewport = VIEWPORTS[size];
  const name = `${shot.name}-${theme}${viewport.suffix}`;
  const route = routes[shot.route] ?? shot.route;
  log(`[${++count}/${total}] ${name}: ${route}`);
  await page.setViewport({
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: viewport.deviceScaleFactor,
  });
  await closeOverlays();
  await setSetting('theme', theme);
  // the same layout every time, unless the shot asks for another
  for (const [setting, value] of Object.entries({
    browseColumns: false,
    letterBar: false,
    smallArt: false,
    visual: false,
    skin: '',
    dynamicTheme: true,
    ...shot.settings,
  })) {
    await setSetting(setting, value);
  }
  for (const [id, values] of Object.entries(shot.pluginSettings ?? {})) {
    for (const [key, value] of Object.entries(values)) {
      await page.evaluate(
        (id, key, value) =>
          document
            .querySelector('lit-musicdb')
            .plugins.setSetting(id, key, value),
        id,
        key,
        value,
      );
    }
  }
  // for the theme's colours to fade over before the page opens
  await sleep(300);
  // no "A new version is available": the dev server may have one waiting
  await page.evaluate(() =>
    document.querySelector('lit-musicdb').updates.setAvailable(undefined),
  );
  // a visualizer draws its frames from the start of the song
  const frames =
    shot.visualizer && Math.round((shot.settle ?? 3000) / FRAME_MS);
  if (frames) await page.evaluate(() => window.screenshotClock.hold());
  // via home, so the page renders afresh
  if (route !== '/') await navigate('/', { settle: false });
  await navigate(route);
  if (route.startsWith('/plugins/')) await pluginPageShown(route);
  const context = { ...helpers, theme, size, routes };
  await shot.prepare?.(context);
  if (frames) {
    // for the page to show, then the frames
    await sleep(1000);
    await pinPlayback();
    await page.evaluate(frames => window.screenshotClock.step(frames), frames);
  } else {
    await sleep(shot.settle ?? 1500);
    await pinPlayback();
  }
  await imagesLoaded();
  await settleAnimations();
  await stillPicture(name);
  await mkdir(options.output, { recursive: true });
  const file = path.join(options.output, `${name}.webp`);
  await page.screenshot({ path: file, type: 'webp', quality: 85 });
  if (shot.animation) {
    const { duration } = shot.animation;
    const animated = path.join(options.output, `${name}-animated.webp`);
    const sequence = frames
      ? await steppedFrames(duration)
      : (await release(), await realTimeFrames(duration));
    await encodeAnimation(sequence, animated, viewport.width / 2);
  }
  await release();
  if (frames) await page.evaluate(() => window.screenshotClock.release());
  await shot.cleanup?.(context);
};

// --- animations ----------------------------------------------------------------------

const ANIMATION_FPS = 20;

/**
 * The visualizer's next frames, after the still: a picture every few frames
 * of the held clock, so they come out the same every time. A list of
 * { data, duration }: PNG bytes, and seconds.
 */
const steppedFrames = async duration => {
  const step = Math.round(1000 / ANIMATION_FPS / FRAME_MS);
  const count = Math.round(duration / 1000 / (step * (FRAME_MS / 1000)));
  const pictures = [];
  for (let i = 0; i < count; i++) {
    await page.evaluate(step => window.screenshotClock.step(step, true), step);
    pictures.push({
      data: Buffer.from(await page.screenshot({ type: 'png' })),
      duration: (step * FRAME_MS) / 1000,
    });
  }
  return pictures;
};

/**
 * What the page shows for `duration` ms with the track playing on: Chrome's
 * screencast, which sends a frame whenever the picture changes. The lyrics'
 * clock was set while the track stood still, so a seek sets it again.
 */
const realTimeFrames = async duration => {
  const session = await page.createCDPSession();
  const received = [];
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    received.push({
      data: Buffer.from(data, 'base64'),
      at: metadata.timestamp,
    });
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await page.evaluate(() =>
    window.playerAudio()?.dispatchEvent(new Event('seeked')),
  );
  await session.send('Page.startScreencast', { format: 'png' });
  const start = Date.now() / 1000;
  await sleep(duration);
  await session.send('Page.stopScreencast');
  await session.detach();
  const end = start + duration / 1000;
  return received
    .filter(({ at }) => at < end)
    .map(({ data, at }, i, list) => ({
      data,
      duration: Math.max(0, (list[i + 1]?.at ?? end) - Math.max(at, start)),
    }))
    .filter(({ duration }) => duration > 0);
};

/** Makes `file`, a looping animated WebP `width` pixels wide, of PNG frames. */
const encodeAnimation = async (frames, file, width) => {
  if (!frames.length) throw new Error(`No frames for ${file}`);
  const folder = await mkdtemp(path.join(tmpdir(), 'jsmusicdb-animation-'));
  try {
    const list = [];
    for (const [i, { data, duration }] of frames.entries()) {
      const frame = `${String(i).padStart(5, '0')}.png`;
      await writeFile(path.join(folder, frame), data);
      list.push(`file '${frame}'`, `duration ${duration.toFixed(4)}`);
    }
    // the concat demuxer leaves out the last duration without the file again
    list.push(list.at(-2));
    await writeFile(path.join(folder, 'frames.txt'), list.join('\n'));
    await run(
      options.ffmpeg,
      [
        ...['-v', 'error', '-y', '-f', 'concat', '-i', 'frames.txt'],
        ...['-vf', `fps=${ANIMATION_FPS},scale=${width}:-1:flags=lanczos`],
        ...['-c:v', 'libwebp_anim', '-quality', '80'],
        ...['-compression_level', '6'],
        ...['-loop', '0', file],
      ],
      { cwd: folder },
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

/** Waits until every image shows, also those that fade in once loaded. */
const imagesLoaded = async () => {
  await page.evaluate(async () => {
    const images = [];
    const walk = root => {
      for (const element of root.querySelectorAll('*')) {
        if (element.localName === 'img' && element.currentSrc) {
          images.push(element);
        }
        if (element.shadowRoot) walk(element.shadowRoot);
      }
    };
    walk(document);
    const timeout = new Promise(done => setTimeout(done, 10000));
    await Promise.race([
      Promise.all(images.map(image => image.decode().catch(() => {}))),
      timeout,
    ]);
  });
  // for the fades that start then
  await sleep(100);
};

/**
 * Waits until the page looks the same twice in a row. Chrome draws images
 * roughly first and finely a moment later, also under the blur of glass, and
 * what was set off late still has to finish.
 */
const stillPicture = async name => {
  let before;
  for (let attempt = 0; attempt < 10; attempt++) {
    const picture = Buffer.from(await page.screenshot({ type: 'png' }));
    if (before?.equals(picture)) return;
    before = picture;
    await sleep(300);
    await settleAnimations();
  }
  log(`  ${name} still changes: it may differ the next time`);
};

/** Back to the wide layout, without dialogs. */
const wide = async () => {
  await closeOverlays();
  await page.setViewport({ width: 1920, height: 1040 });
};

/** What each plugin's storage starts with. */
const storageOf = list =>
  Object.fromEntries(list.map(({ id, storage = {} }) => [id, storage]));

const helpers = {
  page,
  navigate,
  click,
  openEqualizer,
  openLink,
  sleep,
  log,
};

try {
  await page.goto(options.url, { waitUntil: 'domcontentloaded' });
  await waitForApp();
  if (!(await signedIn())) {
    throw new Error(
      `The profile is not signed in: run "pnpm screenshots --login" in ${jsmusicdb}`,
    );
  }
  await inventAccounts();
  await clearCachedListens(page);
  await setSetting('feed', '');
  await fillStorage(storageOf(everyPlugin));
  // the plugins read their storage when they start
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForApp();
  log(`Loading the ${everyPlugin.length} plugins from this checkout`);
  for (const { id } of everyPlugin) {
    await page.evaluate(url => window.loadPlugin(url), `${pluginBase}/${id}/`);
  }
  // and only those: not one the server has that this repository has not
  const others = await page.evaluate(
    async ids => {
      const plugins = document.querySelector('lit-musicdb').plugins;
      const others = plugins
        .list()
        .map(({ plugin }) => plugin.manifest.id)
        .filter(id => !ids.includes(id));
      for (const id of others) await plugins.deactivate(id);
      return others;
    },
    everyPlugin.map(({ id }) => id),
  );
  if (others.length) log(`Turned off ${others.join(', ')} for the run`);

  const album = await findAlbum();
  await play(album);
  const routes = {
    album,
    artist: album.replace(/\/album\/[^/]+\/?$/, ''),
  };

  for (const plugin of plugins) {
    if (plugin.setup) {
      log(`Setting up ${plugin.id}`);
      await wide();
      await plugin.setup({ ...helpers, routes });
    }
    for (const shot of plugin.shots.map(shot => shotOf(plugin, shot))) {
      for (const theme of THEMES) {
        for (const size of shot.sizes) {
          await takeShot(shot, theme, size, routes);
        }
      }
    }
    if (plugin.teardown) {
      await wide();
      await plugin.teardown({ ...helpers, routes });
    }
    // what its shots stored goes, for the screenshots of the others
    await fillStorage(storageOf([plugin]));
  }
  log(`Done: ${count} screenshots in ${path.relative(root, options.output)}`);
} catch (error) {
  log(`Failed: ${error.message}`);
  process.exitCode = 1;
  // what the page showed then, to see what went wrong
  const shown = path.join(tmpdir(), 'jsmusicdb-screenshots-failed.png');
  if (await page.screenshot({ path: shown }).catch(() => undefined)) {
    log(`The page then: ${shown}`);
  }
} finally {
  await browser.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
