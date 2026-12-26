/**
 * Puts the icons of a skin in its stylesheet:
 *
 *   pnpm icons               every skin that has icons
 *   pnpm icons breeze        one skin
 *
 * plugins/{skin}/icons/{name}.svg becomes `--icon-{name}` in skin.css, between
 * two comments at the end of its rule. The names are those of JSMusicDB's
 * docs/PLUGINS.md; an icon without a file keeps the app's own. Run it after
 * changing an icon: the tests compare the two.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { pluginFolders, pluginsDir } from './plugins.mjs';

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

/** The stylesheet of a skin with the icons in its folder, or null without. */
export async function withIcons(folder) {
  const dir = path.join(pluginsDir, folder);
  const files = await readdir(path.join(dir, 'icons')).catch(() => []);
  const icons = files.filter(file => file.endsWith('.svg')).sort();
  if (!icons.length) return null;
  const lines = await Promise.all(
    icons.map(async file => {
      const svg = await readFile(path.join(dir, 'icons', file), 'utf8');
      return `  --icon-${path.basename(file, '.svg')}: ${dataUrl(svg)};\n`;
    }),
  );
  const file = path.join(dir, 'skin.css');
  const css = await readFile(file, 'utf8');
  const start = css.indexOf(START);
  const end = css.indexOf(END);
  const before =
    start < 0 ? css.slice(0, css.lastIndexOf('}')) : css.slice(0, start);
  const after =
    start < 0 ? css.slice(css.lastIndexOf('}')) : css.slice(end + END.length);
  const text = `${before}${START}${lines.join('')}${END}${after}`;
  return format(text, { ...(await resolveConfig(file)), parser: 'css' });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const folder of await pluginFolders(process.argv.slice(2))) {
    const css = await withIcons(folder);
    if (css === null) continue;
    await writeFile(path.join(pluginsDir, folder, 'skin.css'), css);
    console.log(`Wrote the icons of ${folder}`);
  }
}
