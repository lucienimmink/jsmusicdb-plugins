/**
 * The JSON Schema for plugin.json, built from the node-mp3stream API spec
 * in the api-spec submodule. The spec is the single source of truth: the
 * server validates uploads against the same PluginManifest schema, so a
 * manifest that passes here is accepted there.
 */
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { root } from './plugins.mjs';

export const specFile = path.join(root, 'api-spec', 'openapi.yaml');

/** Plugins are in the spec from this version on. */
const FIRST_PLUGIN_SPEC = [6, 1, 0];

const PREFIX = '#/components/schemas/';

/** Copies a schema, pointing $refs at $defs and dropping OpenAPI-only keys. */
function convert(value, found) {
  if (Array.isArray(value)) return value.map(item => convert(item, found));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === 'example' || key === 'discriminator') continue;
    if (key === '$ref' && child.startsWith(PREFIX)) {
      const name = child.slice(PREFIX.length);
      found.add(name);
      out.$ref = `#/$defs/${name}`;
    } else {
      out[key] = convert(child, found);
    }
  }
  return out;
}

function supportsPlugins(version) {
  const parts = version.split(/[.-]/).slice(0, 3).map(Number);
  for (let i = 0; i < 3; i++) {
    if (parts[i] !== FIRST_PLUGIN_SPEC[i]) {
      return parts[i] > FIRST_PLUGIN_SPEC[i];
    }
  }
  return true;
}

/** Reads the spec and returns the manifest schema and the spec's version. */
export async function manifestSchema() {
  try {
    await access(specFile);
  } catch {
    throw new Error(
      'api-spec/openapi.yaml is missing. Run: git submodule update --init',
    );
  }
  const spec = parse(await readFile(specFile, 'utf8'));
  const version = spec.info.version;
  const schemas = spec.components?.schemas ?? {};
  if (!supportsPlugins(version) || !schemas.PluginManifest) {
    throw new Error(
      `api-spec is version ${version}; plugins need 6.1.0 or newer. Run: git submodule update --remote api-spec`,
    );
  }

  const defs = {};
  const queue = new Set();
  const manifest = convert(schemas.PluginManifest, queue);
  for (const name of queue) {
    if (!schemas[name]) throw new Error(`The spec has no schema ${name}`);
    defs[name] = convert(schemas[name], queue);
  }

  const schema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'urn:jsmusicdb:plugin-manifest',
    title: 'JSMusicDB plugin manifest (plugin.json)',
    $comment: `Built from the node-mp3stream API spec ${version} in api-spec/. Do not edit.`,
    ...manifest,
    $defs: Object.fromEntries(
      Object.entries(defs).sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  return { schema, version };
}
