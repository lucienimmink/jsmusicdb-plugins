/**
 * Checks plugins the way node-mp3stream does when one is uploaded, and a
 * little more, listing every problem at once:
 *
 *   pnpm validate               every plugin
 *   pnpm validate starter       one plugin
 */
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { satisfies } from 'semver';
import { manifestSchema } from './manifest-schema.mjs';
import {
  allowedExtensions,
  pluginFiles,
  pluginFolders,
  readManifest,
  root,
} from './plugins.mjs';

let schema;
try {
  const built = await manifestSchema();
  schema = built.schema;
  console.log(`Checking against API spec ${built.version}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats.default(ajv);
const validateManifest = ajv.compile(schema);

/** The schema for each setting `type`, to check settings one by one. */
const settingTypes = Object.fromEntries(
  schema.$defs.PluginSetting.oneOf.map(({ $ref }) => [
    schema.$defs[$ref.split('/').pop()].properties.type.const,
    ajv.getSchema(`${schema.$id}${$ref}`),
  ]),
);

function describe(error, prefix = '') {
  const where = prefix + error.instancePath || '(root)';
  const extra = error.params.additionalProperty
    ? ` (${error.params.additionalProperty})`
    : '';
  return `plugin.json ${where}: ${error.message}${extra}`;
}

/**
 * Checks the manifest against the schema. A setting matches one of several
 * schemas, by its `type`, and Ajv would explain why it fails each of them;
 * instead, check every setting against the schema of its own type only.
 */
function schemaProblems(manifest) {
  if (validateManifest(manifest)) return [];
  const settings = manifest.contributes?.settings;
  if (!Array.isArray(settings))
    return validateManifest.errors.map(e => describe(e));

  const inSettings = '/contributes/settings/';
  const problems = validateManifest.errors
    .filter(e => !e.instancePath.startsWith(inSettings))
    .map(e => describe(e));
  settings.forEach((setting, index) => {
    const prefix = `${inSettings}${index}`;
    const validate = settingTypes[setting?.type];
    if (!validate) {
      const types = Object.keys(settingTypes).join(', ');
      problems.push(`plugin.json ${prefix}/type: must be one of ${types}`);
    } else if (!validate(setting)) {
      problems.push(...validate.errors.map(e => describe(e, prefix)));
    }
  });
  return problems;
}

async function check(folder) {
  const problems = [];
  let manifest;
  try {
    manifest = await readManifest(folder);
  } catch (error) {
    return [`plugin.json: ${error.message}`];
  }

  problems.push(...schemaProblems(manifest));

  if (manifest.id && manifest.id !== folder) {
    problems.push(
      `plugin.json: id "${manifest.id}" must match its folder, plugins/${folder}`,
    );
  }

  // those of someone else may be meant, so one that is not here is fine
  for (const [id, range] of Object.entries(manifest.requires ?? {})) {
    if (id === manifest.id) {
      problems.push('plugin.json: a plugin cannot require itself');
    }
    if (!(await pluginFolders()).includes(id)) {
      console.warn(`  ${folder} requires ${id}, which is not in plugins/`);
      continue;
    }
    const { version } = await readManifest(id);
    if (!satisfies(version, range)) {
      problems.push(
        `plugin.json: requires ${id} ${range}, but plugins/${id} is ${version}`,
      );
    }
  }

  const files = await pluginFiles(folder);
  for (const file of files) {
    if (!allowedExtensions.has(path.extname(file).toLowerCase())) {
      problems.push(`${file}: files of this type are not allowed`);
    }
  }

  const mustExist = [manifest.entry, manifest.icon];
  const contributes = manifest.contributes ?? {};
  for (const [point, items] of Object.entries(contributes)) {
    if (point === 'settings' || !Array.isArray(items)) continue;
    for (const item of items) mustExist.push(item.icon);
  }
  for (const file of mustExist) {
    if (typeof file === 'string' && !files.includes(file)) {
      problems.push(`plugin.json: ${file} is not in the plugin`);
    }
  }

  if (manifest.entry && files.includes(manifest.entry)) {
    const code = await readFile(
      path.join(root, 'plugins', folder, manifest.entry),
      'utf8',
    );
    if (
      !/export\s+(async\s+)?function\s+activate\b|export\s*\{[^}]*\bactivate\b/.test(
        code,
      )
    ) {
      problems.push(`${manifest.entry}: must export an activate() function`);
    }
  }

  const keys = new Set();
  for (const setting of contributes.settings ?? []) {
    if (keys.has(setting.key)) {
      problems.push(`plugin.json: setting "${setting.key}" is declared twice`);
    }
    keys.add(setting.key);
  }

  return problems;
}

const folders = await pluginFolders(process.argv.slice(2));
let failed = 0;
for (const folder of folders) {
  const problems = await check(folder);
  if (problems.length) {
    failed++;
    console.error(`✗ ${folder}`);
    for (const problem of problems) console.error(`    ${problem}`);
  } else {
    console.log(`✓ ${folder}`);
  }
}
if (!folders.length) console.log('No plugins found in plugins/');
if (failed) process.exit(1);
