/**
 * Makes the variants of a skin, such as one with frosted glass:
 *
 *   pnpm variants            every skin that has variants
 *   pnpm variants linux      one plugin, with all its styles
 *
 * plugins/{skin}/variants/{name}.css has only what differs from skin.css. The
 * two together become plugins/{skin}/{name}.css, which is what the app loads:
 * a skin is one stylesheet. Run it after changing either, and after
 * `pnpm icons`: the tests compare them. A skin with styles has the same in
 * plugins/{skin}/styles/{style}/.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { skinFolders, pluginsDir } from './plugins.mjs';

/** The custom properties of a skin, in order. An icon has no `;` in it. */
const propertiesOf = css =>
  new Map(
    css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .match(/^\s*:root\s*\{([^{}]*)\}\s*$/)[1]
      .split(';')
      .map(part => part.trim())
      .filter(Boolean)
      .map(part => {
        const colon = part.indexOf(':');
        return [part.slice(0, colon).trim(), part.slice(colon + 1).trim()];
      }),
  );

/** The variants of a skin: the file name and the stylesheet of each. */
export async function variantsOf(folder) {
  const dir = path.join(pluginsDir, folder);
  const files = await readdir(path.join(dir, 'variants')).catch(() => []);
  return Promise.all(
    files.sort().map(async name => {
      const read = file => readFile(path.join(dir, file), 'utf8');
      const properties = propertiesOf(await read('skin.css'));
      const changes = propertiesOf(await read(path.join('variants', name)));
      for (const [property, value] of changes) properties.set(property, value);
      const rules = [...properties].map(([key, value]) => `${key}: ${value};`);
      const text = `/* skin.css with variants/${name}, by \`pnpm variants\` */
:root {
${rules.join('\n')}
}
`;
      const file = path.join(dir, name);
      const config = await resolveConfig(file);
      return { file, css: await format(text, { ...config, parser: 'css' }) };
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const folder of await skinFolders(process.argv.slice(2))) {
    for (const { file, css } of await variantsOf(folder)) {
      await writeFile(file, css);
      console.log(`Wrote ${path.relative(pluginsDir, file)}`);
    }
  }
}
