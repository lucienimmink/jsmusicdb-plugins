import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import { iconSheets } from '../scripts/icons.mjs';
import {
  addsSkin,
  pluginFolders,
  pluginsDir,
  readManifest,
  root,
  skinFolders,
} from '../scripts/plugins.mjs';
import { BASE, ruleProblems, skinProblems } from '../scripts/skins.mjs';
import { variantsOf } from '../scripts/variants.mjs';
import { fakeHost } from './fake-host.mjs';

// every plugin with a skin, so a new one is checked without being listed here
for (const folder of await pluginFolders()) {
  if (!(await addsSkin(folder))) continue;
  describe(`${folder}'s skins`, { concurrency: true }, async () => {
    const { entry, contributes } = await readManifest(folder);
    const file = path.join(pluginsDir, folder, entry);
    const { activate } = await import(pathToFileURL(file).href);
    const skinsWith = async settings => {
      const host = fakeHost({ settings });
      await activate(host);
      return Object.entries(host.calls.skins);
    };
    const settings = Object.fromEntries(
      (contributes?.settings ?? []).map(s => [s.key, s.default]),
    );
    const skins = [];
    for (const [id, skin] of await skinsWith(settings)) {
      const { options } =
        contributes?.settings?.find(({ key }) => key === skin.styles) ?? {};
      if (!options) skins.push([id, skin]);
      // every style of it
      for (const style of options ?? []) {
        const styled = await skinsWith({ ...settings, [skin.styles]: style });
        skins.push([`${id}, ${style},`, Object.fromEntries(styled)[id]]);
      }
    }

    it('are there once it is on', () => assert.ok(skins.length));
    for (const [id, { title, stylesheet, uses, modern }] of skins) {
      if (uses !== undefined) {
        it(`${id} uses another skin`, () => assert.ok(title, 'a title'));
        continue;
      }
      it(`${id} only sets custom properties, and stays readable`, async () => {
        assert.ok(title, 'a title');
        const file = path.join(pluginsDir, folder, stylesheet);
        const css = await readFile(file, 'utf8');
        assert.deepEqual(await skinProblems(css), []);
        // the app has frosted glass itself, so a skin without a word on it too
        assert.equal(
          modern === true,
          !/--frosted-glass:\s*0/.test(css),
          'modern: true is for a skin with frosted glass',
        );
      });
    }
  });
}

describe('the check of a skin', { concurrency: true }, () => {
  it('takes one :root rule with custom properties', () => {
    assert.deepEqual(
      ruleProblems('/* a */ :root { --primary: red; --frosted-glass: 0; }'),
      [],
    );
    for (const css of [
      'body { display: none; }',
      ':root { --primary: red; } a { color: red; }',
      '@import "https://example.com/a.css"; :root { --primary: red; }',
      ':root { color: red; }',
      ':root { --primary: red !important; }',
      ':root { --card-shadow: url(https://example.com/a.png); }',
      ':root { --dynamic-accent: red; }',
      ':root { --icon-home: url(https://example.com/a.svg); }',
      ':root { --frosted-glass: 0.5; }',
    ]) {
      assert.ok(ruleProblems(css).length, css);
    }
  });

  it('finds text that is hard to read, in the theme that has it', async () => {
    const problems = await skinProblems(
      ':root { --dim-opacity: 0.8; --focus-ring: var(--text-color); --text-color: light-dark(#999, #fff); }',
    );
    assert.ok(problems.some(p => p.startsWith('light: --text-color on')));
    assert.ok(!problems.some(p => p.startsWith('dark: --text-color on')));
  });

  it('finds an accent that only some album art gives', async () => {
    const problems = await skinProblems(
      ':root { --dim-opacity: 0.8; --focus-ring: var(--text-color); --primary: var(--dynamic-accent, light-dark(#00f, #aaf)); }',
    );
    assert.ok(
      problems.some(p => /--primary on .*\(--dynamic-accent: /.test(p)),
    );
  });

  it('measures the chosen row, a menu and a field', async () => {
    const problems = await skinProblems(`:root {
      --selected-color: var(--selected-bg);
      --menu-hover-color: var(--background3);
      --toggle-selected-color: var(--background);
      --field-bg: var(--text-color);
    }`);
    for (const colour of [
      '--selected-color on',
      '--menu-hover-color on',
      '--toggle-selected-color on',
      '--text-color on --field-bg',
    ]) {
      assert.ok(
        problems.some(p => p.includes(colour)),
        colour,
      );
    }
  });

  it('measures the header bar, the tabs, the notes and a switch', async () => {
    const problems = await skinProblems(`:root {
      --headerbar-color: var(--headerbar-bg);
      --tab-selected-color: var(--background);
      --tab-selected-bg: var(--background);
      --toast-color: #000;
      --tooltip-color: #000;
      --switch-thumb: var(--background3);
      --switch-track: var(--background3);
    }`);
    for (const colour of [
      '--headerbar-color',
      '--tab-selected-color',
      '--toast-color',
      '--tooltip-color',
      '--switch-thumb',
    ]) {
      assert.ok(
        problems.some(problem => problem.includes(`${colour} on `)),
        colour,
      );
    }
  });

  it('wants surfaces that hide what is under them', async () => {
    const problems = await skinProblems(':root { --background: #fff8; }');
    assert.match(problems.join(), /see-through/);
  });

  const app = path.join(root, '..', 'JSMusicDB', 'src', 'styles', 'base.css');
  it(
    'goes over the styles the app has now',
    { skip: !existsSync(app) && 'no JSMusicDB checkout next to this one' },
    async () => {
      assert.equal(
        await readFile(BASE, 'utf8'),
        await readFile(app, 'utf8'),
        `copy ${app} to ${BASE}`,
      );
    },
  );

  it('has its variants up to date', async () => {
    for (const folder of await skinFolders()) {
      for (const { file, css } of await variantsOf(folder)) {
        assert.ok(
          css === (await readFile(file, 'utf8')),
          `pnpm variants ${folder}`,
        );
      }
    }
  });

  it('has the icons of its folder in its stylesheet', async () => {
    for (const folder of await skinFolders()) {
      for (const { file, css } of await iconSheets(folder)) {
        assert.ok(
          css === (await readFile(file, 'utf8')),
          `pnpm icons ${folder}`,
        );
      }
    }
  });
});
