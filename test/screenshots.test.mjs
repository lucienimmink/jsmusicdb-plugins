import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import {
  pluginFiles,
  pluginFolders,
  pluginsDir,
  readManifest,
  root,
} from '../scripts/plugins.mjs';

const SIZES = { wide: '', narrow: '-xs' };

/**
 * The images a plugin's screenshots.mjs makes, as scripts/screenshots.mjs
 * names them: each still, and its animation when it has one, which the
 * README shows in its place. A visualizer has one unless it says null.
 */
const imagesOf = ({ shots }) =>
  shots.flatMap(shot => {
    const animated = shot.visualizer
      ? shot.animation !== null
      : !!shot.animation;
    return (
      shot.sizes ?? (shot.visualizer ? ['wide'] : ['wide', 'narrow'])
    ).flatMap(size =>
      ['light', 'dark'].map(theme => {
        const still = `${shot.name}-${theme}${SIZES[size]}`;
        return { still, shown: animated ? `${still}-animated` : still };
      }),
    );
  });

for (const folder of await pluginFolders()) {
  describe(`${folder}'s screenshots`, () => {
    const file = path.join(pluginsDir, folder, 'screenshots.mjs');
    const load = async () => (await import(pathToFileURL(file).href)).default;

    it('are described in its screenshots.mjs', async () => {
      assert.ok(existsSync(file), `plugins/${folder}/screenshots.mjs`);
      const { shots } = await load();
      assert.ok(Array.isArray(shots) && shots.length, 'shots');
    });

    it('each have a name of their own and somewhere to go', async () => {
      const { shots } = await load();
      const { contributes = {} } = await readManifest(folder);
      const visualizers = (contributes.nowPlayingVisualizers ?? []).map(
        ({ id }) => id,
      );
      const names = shots.map(({ name }) => name);
      assert.equal(new Set(names).size, names.length, 'names');
      for (const shot of shots) {
        assert.match(shot.name, /^[a-z0-9-]+$/);
        assert.ok(shot.route || shot.visualizer, `${shot.name}: a route`);
        if (shot.visualizer) {
          assert.ok(visualizers.includes(shot.visualizer), shot.visualizer);
        }
        for (const size of shot.sizes ?? []) assert.ok(size in SIZES, size);
      }
    });

    it('are all in its README, and only those', async () => {
      const readme = await readFile(
        path.join(pluginsDir, folder, 'README.md'),
        'utf8',
      );
      const shown = [
        ...readme.matchAll(/docs\/screenshots\/([a-z0-9-]+)\.webp/g),
      ].map(([, name]) => name);
      const made = imagesOf(await load());
      assert.deepEqual(new Set(shown), new Set(made.map(({ shown }) => shown)));
      for (const name of new Set(made.flatMap(Object.values))) {
        assert.ok(
          existsSync(path.join(root, 'docs', 'screenshots', `${name}.webp`)),
          `docs/screenshots/${name}.webp: run pnpm screenshots ${folder}`,
        );
      }
    });

    it('stay out of its zip', async () => {
      assert.ok(!(await pluginFiles(folder)).includes('screenshots.mjs'));
    });
  });
}
