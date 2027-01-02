/**
 * Puts the icons of a skin in its stylesheet:
 *
 *   pnpm icons               every skin that has icons
 *   pnpm icons linux         one plugin, with all its styles
 *
 * plugins/{skin}/icons/{name}.svg becomes `--icon-{name}` in skin.css, between
 * two comments at the end of its rule. The names are those of JSMusicDB's
 * docs/PLUGINS.md; an icon without a file keeps the app's own. What is in
 * icons/{variant}/ goes in variants/{variant}.css the same way. Run it after
 * changing an icon: the tests compare the two. A skin with styles has the same
 * in plugins/{skin}/styles/{style}/.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { skinFolders, pluginsDir } from './plugins.mjs';

const START = "  /* the system's own icons, by `pnpm icons`; see ICONS.md */\n";
const END = '  /* end of the icons */\n';

/** An SVG as an address in CSS, without what ends a declaration or a rule. */
export const dataUrl = svg => {
  const size = svg.match(/^<svg[^>]*?\swidth="([\d.]+)"/)?.[1];
  const scaled =
    /^<svg[^>]*\sviewBox=/.test(svg) || !size
      ? svg
      : svg.replace('<svg', `<svg viewBox="0 0 ${size} ${size}"`);
  const code = scaled
    .trim()
    .replace(/"/g, "'")
    .replace(/[%#{}<>;\\\n]/g, c => encodeURIComponent(c).padStart(3, '%'));
  return `url("data:image/svg+xml,${code.replace(/\\/g, '%5C')}")`;
};

/** The stylesheets of a skin that have icons: that of the skin and its variants. */
export async function iconSheets(folder) {
  const dir = path.join(pluginsDir, folder);
  const entries = await readdir(path.join(dir, 'icons'), {
    withFileTypes: true,
  }).catch(() => []);
  const variants = entries.filter(entry => entry.isDirectory());
  const sheets = await Promise.all([
    withIcons(path.join(dir, 'icons'), path.join(dir, 'skin.css')),
    ...variants.map(({ name }) =>
      withIcons(
        path.join(dir, 'icons', name),
        path.join(dir, 'variants', `${name}.css`),
      ),
    ),
  ]);
  return sheets.filter(Boolean);
}

/** A stylesheet with the icons of a folder, or null when that has none. */
async function withIcons(dir, file) {
  const files = await readdir(dir).catch(() => []);
  const icons = files.filter(file => file.endsWith('.svg')).sort();
  if (!icons.length) return null;
  const lines = await Promise.all(
    icons.map(async file => {
      const svg = await readFile(path.join(dir, file), 'utf8');
      return `  --icon-${path.basename(file, '.svg')}: ${dataUrl(svg)};\n`;
    }),
  );
  const css = await readFile(file, 'utf8');
  const start = css.indexOf(START);
  const end = css.indexOf(END);
  const before =
    start < 0 ? css.slice(0, css.lastIndexOf('}')) : css.slice(0, start);
  const after =
    start < 0 ? css.slice(css.lastIndexOf('}')) : css.slice(end + END.length);
  const text = `${before}${START}${lines.join('')}${END}${after}`;
  const config = await resolveConfig(file);
  return { file, css: await format(text, { ...config, parser: 'css' }) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const folder of await skinFolders(process.argv.slice(2))) {
    for (const { file, css } of await iconSheets(folder)) {
      await writeFile(file, css);
      console.log(`Wrote the icons of ${path.relative(pluginsDir, file)}`);
    }
  }
}
