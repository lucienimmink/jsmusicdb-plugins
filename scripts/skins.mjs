/**
 * Checks a skin, whoever made it: that it only sets custom properties, and
 * that everything stays readable with it. `pnpm check` does so for every
 * plugin with a skin; for any other stylesheet:
 *
 *   pnpm check-skin path/to/skin.css
 *
 * The contrast is measured in Chrome (CHROME_PATH says which), as only a
 * browser works out light-dark(), color-mix() and the relative colours: in
 * light and dark, with the skin's own accent and with those that album art
 * and the system can give. The limits are WCAG 2.2 AA's: 4.5 for text, 3 for the focus ring.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { root } from './plugins.mjs';

/** A copy of JSMusicDB's src/styles/base.css, which a skin goes over. */
export const BASE = path.join(root, 'test', 'jsmusicdb-base.css');

/** What stays the app's: the accents of album art and the system, and what it moves by hand. */
const APPS_OWN =
  /^--(dynamic-accent|dynamic-primary|system-accent|system-primary|colour-transition|split)$/;

/** What a skin says yes or no to. */
const SWITCHES =
  /^--(frosted-glass|backdrop-greyscale|album-header-art|soft-backdrop|sticky-headings|heading-glass)$/;

/** What is wrong with the way a skin is written. */
export function ruleProblems(css) {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const [, rules] = code.match(/^:root\s*\{([^{}]*)\}$/) ?? [];
  if (rules === undefined) return ['must be one :root rule and nothing else'];
  const problems = [];
  for (const declaration of rules.split(';').map(part => part.trim())) {
    if (!declaration) continue;
    const [, name] = declaration.match(/^(--[a-z0-9-]+)\s*:/) ?? [];
    if (!name) problems.push(`only custom properties: ${declaration}`);
    else if (APPS_OWN.test(name)) problems.push(`${name} is the app's own`);
    if (/!\s*important/i.test(declaration)) {
      problems.push(`${name}: no !important`);
    }
    if (SWITCHES.test(name) && !/:\s*[01]$/.test(declaration)) {
      problems.push(`${name} is 1 (yes) or 0 (no)`);
    }
    // it would tell another server who uses the skin
    // an icon is an image in the stylesheet itself, which fetches nothing
    const code = /^--icon-[a-z-]+\s*:/.test(declaration)
      ? declaration.replace(/url\("data:image\/svg\+xml,[^"]*"\)/, '')
      : declaration;
    if (/url\(|image-set\(|src\(|\\/i.test(code)) {
      problems.push(`${name}: no addresses or escapes`);
    }
  }
  return problems;
}

/** Runs in the browser: the pairs of colours that are too close. */
function measure(base, css) {
  const sheetOf = text => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    return sheet;
  };
  const accentSheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [sheetOf(base), sheetOf(css), accentSheet];

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  // mixes with currentColor take the colour of the text
  const text = document.createElement('div');
  text.style.color = 'var(--text-color)';
  const probe = document.createElement('div');
  text.append(probe);
  document.body.append(text);

  /** A colour as it shows, over another one when it is see-through. */
  const shown = (value, under) => {
    probe.style.backgroundColor = value;
    context.clearRect(0, 0, 1, 1);
    for (const colour of [
      under && `rgb(${under.slice(0, 3).join(' ')})`,
      getComputedStyle(probe).backgroundColor,
    ]) {
      if (!colour) continue;
      context.fillStyle = colour;
      context.fillRect(0, 0, 1, 1);
    }
    return [...context.getImageData(0, 0, 1, 1).data];
  };
  const luminance = ([r, g, b]) => {
    const [x, y, z] = [r, g, b].map(value =>
      value / 255 <= 0.04045
        ? value / 255 / 12.92
        : ((value / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const contrast = (one, other) => {
    const [dark, light] = [luminance(one), luminance(other)].sort(
      (a, b) => a - b,
    );
    return (light + 0.05) / (dark + 0.05);
  };

  const colours = ['rgb(0 0 0)', 'rgb(128 128 128)', 'rgb(255 255 255)'];
  for (let hue = 0; hue < 360; hue += 30) {
    for (const tone of ['90% 50%', '60% 25%', '70% 80%']) {
      colours.push(`hsl(${hue} ${tone})`);
    }
  }

  const accents = ['', ...colours.map(colour => `--dynamic-accent: ${colour}`)];
  if (css.includes('--system-')) {
    accents.push(...colours.map(colour => `--system-accent: ${colour}`));
  }

  const problems = [];
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme;
    const worst = new Map();
    for (const accent of accents) {
      accentSheet.replaceSync(`:root { ${accent} }`);
      const note = (what, ratio, least) => {
        if (ratio >= least || ratio >= (worst.get(what)?.ratio ?? 99)) return;
        worst.set(what, { ratio, least, accent });
      };
      for (const surface of [
        '--background',
        '--background2',
        '--background3',
        '--headerbar-bg',
        '--sidebar-bg',
        '--secondary-sidebar-bg',
      ]) {
        const under = shown(`var(${surface})`);
        if (under[3] < 255) {
          problems.push(`${theme}: ${surface} must not be see-through`);
          return [...new Set(problems)];
        }
        const on = (value, least, name) =>
          note(
            `${name} on ${surface}`,
            contrast(shown(value, under), under),
            least,
          );
        // a header bar in a colour of its own has only its own text on it
        if (surface === '--headerbar-bg' && /--headerbar-color\s*:/.test(css)) {
          text.style.color = 'var(--headerbar-color)';
          on('var(--headerbar-color)', 4.5, '--headerbar-color');
          on(
            'rgb(from var(--headerbar-color) r g b / calc(alpha * 0.7))',
            4.5,
            'the subtitle',
          );
          on('var(--headerbar-focus-ring)', 3, '--headerbar-focus-ring');
          for (const fill of ['--hover-bg', '--active-bg']) {
            const filled = shown(`var(${fill})`, under);
            note(
              `--headerbar-color on ${fill} over ${surface}`,
              contrast(shown('var(--headerbar-color)', filled), filled),
              4.5,
            );
          }
          text.style.color = 'var(--text-color)';
          continue;
        }
        on('var(--text-color)', 4.5, '--text-color');
        on(
          'rgb(from var(--text-color) r g b / calc(alpha * var(--dim-opacity)))',
          4.5,
          'dimmed text (--dim-opacity)',
        );
        on('var(--primary)', 4.5, '--primary');
        on('var(--heading-color, var(--text-color))', 4.5, '--heading-color');
        on('var(--error-color)', 4.5, '--error-color');
        on('var(--focus-ring)', 3, '--focus-ring');
        // the chosen row, and what is dimmed in it
        for (const [fill, colour, dimmed] of [
          ['--selected-bg', '--selected-color', '--selected-dim-opacity'],
          ['--selected-hover-bg', '--selected-color', '--selected-dim-opacity'],
          [
            '--selected-focus-bg',
            '--selected-focus-color',
            '--selected-focus-dim-opacity',
          ],
          [
            '--selected-focus-hover-bg',
            '--selected-focus-color',
            '--selected-focus-dim-opacity',
          ],
        ]) {
          const filled = shown(`var(${fill})`, under);
          const chosen = shown(`var(${colour})`, filled);
          note(
            `${colour} on ${fill} over ${surface}`,
            contrast(chosen, filled),
            4.5,
          );
          const dim = chosen.map(
            (value, i) =>
              filled[i] +
              (value - filled[i]) *
                Number(getComputedStyle(probe).getPropertyValue(dimmed)),
          );
          note(
            `dimmed text (${dimmed}) on ${fill} over ${surface}`,
            contrast(dim, filled),
            4.5,
          );
        }
        for (const fill of [
          '--field-bg',
          '--hover-bg',
          '--active-bg',
          '--button-bg',
          '--button-hover-bg',
          '--button-active-bg',
        ]) {
          const filled = shown(`var(${fill})`, under);
          note(
            `--text-color on ${fill} over ${surface}`,
            contrast(shown('var(--text-color)', filled), filled),
            4.5,
          );
        }
      }
      /** Text on a surface of its own, which may be see-through. */
      const pair = (colour, fill, under, least = 4.5) => {
        const filled = shown(`var(${fill})`, under);
        note(
          `${colour} on ${fill}`,
          contrast(shown(`var(${colour})`, filled), filled),
          least,
        );
      };
      const page = shown('var(--background)');
      const menu = shown('var(--background3)');
      pair('--menu-hover-color', '--menu-hover-bg', menu);
      pair('--menu-hover-color', '--menu-active-bg', menu);
      // in the trough of their row
      for (const surface of [page, menu]) {
        const trough = shown('var(--toggle-group-bg)', surface);
        pair('--text-color', '--toggle-bg', trough);
        pair('--toggle-selected-color', '--toggle-selected-bg', trough);
      }
      pair('--toast-color', '--toast-bg', page);
      pair('--tooltip-color', '--tooltip-bg', page);
      pair('--tab-selected-color', '--tab-selected-bg', page);
      pair('--dialog-tab-selected-color', '--dialog-tab-selected-bg', page);
      // an icon, on the solid player and on Now playing
      for (const surface of ['--background', '--background2']) {
        for (const fill of ['', '-hover', '-active']) {
          const under = shown(`var(${surface})`);
          pair('--play-button-color', `--play-button${fill}-bg`, under, 3);
        }
      }
      // the app's own white on a light accent stays as it is
      if (/--switch-(thumb(-on)?|track)\s*:/.test(css)) {
        const card = shown('var(--background3)');
        pair('--switch-thumb', '--switch-track', card, 3);
        pair('--switch-thumb-on', '--switch-track-on', card, 3);
      }
      for (const surface of ['--background2', '--background3']) {
        const under = shown(`var(${surface})`);
        for (const fill of ['', '-hover']) {
          pair('--button-primary-color', `--button-primary${fill}-bg`, under);
        }
      }
      // the tick of a check box, and the bar at the top of a dialog
      pair('--check-mark', '--check-on-bg', menu, 3);
      const top = shown('var(--dialog-header-bg)', page);
      text.style.color = 'var(--dialog-header-color)';
      pair('--dialog-header-color', '--dialog-header-bg', page);
      pair('--dialog-header-focus-ring', '--dialog-header-bg', page, 3);
      pair('--dialog-close-color', '--dialog-close-bg', top, 3);
      pair('--dialog-close-color', '--dialog-close-hover-bg', top, 3);
      // buttons that unlink, clear or delete
      text.style.color = 'var(--button-destructive-color)';
      for (const surface of ['--background2', '--background3']) {
        const under = shown(`var(${surface})`);
        pair('--button-destructive-color', '--button-destructive-bg', under);
      }
      text.style.color = 'var(--headerbar-color)';
      const bar = shown('var(--headerbar-bg)');
      pair('--headerbar-color', '--headerbar-bg', page);
      pair('--tab-selected-color', '--tab-selected-bg', bar);
      text.style.color = 'var(--text-color)';
      const primary = shown('var(--primary)');
      note(
        '--letter-color on --primary',
        contrast(shown('var(--letter-color)', primary), primary),
        4.5,
      );
      note(
        'white on --error-bg',
        contrast([255, 255, 255], shown('var(--error-bg)')),
        4.5,
      );
    }
    for (const [what, { ratio, least, accent }] of worst) {
      problems.push(
        `${theme}: ${what} is ${ratio.toFixed(2)}, must be ${least}` +
          (accent ? ` (${accent})` : ''),
      );
    }
  }
  return problems;
}

const findChrome = () => {
  const found = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(file => file && existsSync(file));
  if (!found) throw new Error('Chrome not found: set CHROME_PATH');
  return found;
};

/** The colours of a skin that are too close to read. */
export async function contrastProblems(css) {
  const chrome = findChrome();
  const folder = await mkdtemp(path.join(tmpdir(), 'jsmusicdb-skin-'));
  try {
    const page = path.join(folder, 'skin.html');
    const args = [await readFile(BASE, 'utf8'), css]
      .map(text => JSON.stringify(text).replaceAll('<', '\\u003c'))
      .join(', ');
    await writeFile(
      page,
      `<!doctype html><meta charset="utf-8"><body><script>
let result;
try { result = { problems: (${measure})(${args}) }; }
catch (error) { result = { error: String(error) }; }
document.body.textContent = '[[' + encodeURIComponent(JSON.stringify(result)) + ']]';
</script>`,
    );
    const { stdout } = await promisify(execFile)(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        // GitHub's runners do not allow Chrome its sandbox
        ...(process.env.CI ? ['--no-sandbox'] : []),
        `--user-data-dir=${path.join(folder, 'profile')}`,
        '--dump-dom',
        pathToFileURL(page).href,
      ],
      { timeout: 60000, maxBuffer: 1e7 },
    );
    const [, found] = stdout.match(/\[\[([^\]<]+)\]\]<\/body>/) ?? [];
    if (!found) throw new Error('Chrome did not measure the skin');
    const { problems, error } = JSON.parse(decodeURIComponent(found));
    if (error) throw new Error(error);
    return problems;
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Everything that is wrong with a skin; colours only once the rules are right. */
export async function skinProblems(css) {
  const problems = ruleProblems(css);
  return problems.length ? problems : contrastProblems(css);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('Which skin? pnpm check-skin path/to/skin.css');
    process.exit(1);
  }
  for (const file of files) {
    const problems = await skinProblems(await readFile(file, 'utf8'));
    console.log(`${problems.length ? '✗' : '✓'} ${file}`);
    for (const problem of problems) console.log(`    ${problem}`);
    if (problems.length) process.exitCode = 1;
  }
}
