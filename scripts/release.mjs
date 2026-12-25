/**
 * Publishes the plugins as GitHub releases, with the GitHub CLI:
 *
 *   pnpm release             what is new
 *   pnpm release --dry-run   only says what is new
 *
 * The release workflow runs it on every push to main. A plugin is new when
 * there is no release named {id}@{version} yet, so a changed plugin goes out
 * once its version in plugin.json is raised, and not before.
 *
 * Each version gets a release of its own, with {id}-{version}.zip. The release
 * "downloads" has the newest version of every plugin as {id}.zip. It is the
 * one GitHub calls latest, so a link to it always works:
 * https://github.com/lucienimmink/jsmusicdb-plugins/releases/latest/download/lyrics.zip
 */
import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { pluginFolders, readManifest, root } from './plugins.mjs';

const DOWNLOADS = 'downloads';
const dryRun = process.argv.includes('--dry-run');
const run = promisify(execFile);
const gh = async (...args) => (await run('gh', args, { cwd: root })).stdout;

const releases = new Set(
  JSON.parse(
    await gh('release', 'list', '--limit', '1000', '--json', 'tagName'),
  ).map(({ tagName }) => tagName),
);
const plugins = await Promise.all(
  (await pluginFolders([])).map(async folder => {
    const { id, name, version, description } = await readManifest(folder);
    return { id, name, version, description, tag: `${id}@${version}` };
  }),
);
const fresh = plugins.filter(({ tag }) => !releases.has(tag));

if (!fresh.length) console.log('Every version is released already.');
for (const { tag } of fresh) console.log(`New: ${tag}`);
if (dryRun || !fresh.length) process.exit(0);

await run(process.execPath, [
  path.join(root, 'scripts/build.mjs'),
  ...fresh.map(({ id }) => id),
]);

// the commit the zips were built from
const target = process.env.GITHUB_SHA
  ? ['--target', process.env.GITHUB_SHA]
  : [];
const { nameWithOwner } = JSON.parse(
  await gh('repo', 'view', '--json', 'nameWithOwner'),
);
const url = `https://github.com/${nameWithOwner}`;
const notes = [
  'The newest version of every plugin. In JSMusicDB, open Preferences › Plugins and choose _Install a plugin…_',
  '',
  '| Plugin | Version | What it does |',
  '| --- | --- | --- |',
  ...plugins.map(
    ({ id, name, version, description }) =>
      `| [${name}](${url}/releases/latest/download/${id}.zip) | ${version} | ${description} |`,
  ),
].join('\n');

if (!releases.has(DOWNLOADS)) {
  // prettier-ignore
  await gh('release', 'create', DOWNLOADS, '--title', 'Plugins to download',
    '--notes', notes, '--latest', ...target);
}

const folder = await mkdtemp(path.join(tmpdir(), 'plugins-'));
try {
  for (const { id, name, version, description, tag } of fresh) {
    const zip = path.join(root, 'dist', `${id}-${version}.zip`);
    const newest = path.join(folder, `${id}.zip`);
    await copyFile(zip, newest);
    await gh('release', 'upload', DOWNLOADS, newest, '--clobber');
    // last: when something goes wrong, the next run does this plugin again
    // prettier-ignore
    await gh('release', 'create', tag, zip, '--title', `${name} ${version}`,
      '--notes', `${description}\n\n[About this plugin](${url}/tree/${encodeURIComponent(tag)}/plugins/${id})`,
      '--latest=false', ...target);
    console.log(`Released ${tag}`);
  }
} finally {
  await rm(folder, { recursive: true, force: true });
}
await gh('release', 'edit', DOWNLOADS, '--notes', notes, '--latest');
