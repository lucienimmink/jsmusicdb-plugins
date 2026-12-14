/**
 * Writes schema/plugin.schema.json from the api-spec submodule, for editors
 * that check plugin.json as you type. It runs after `pnpm install`; run it
 * again after updating the submodule:
 *
 *   pnpm schema
 *
 * The file is not committed: `pnpm validate` reads the spec itself.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { manifestSchema } from './manifest-schema.mjs';
import { root } from './plugins.mjs';

try {
  const { schema, version } = await manifestSchema();
  const dir = path.join(root, 'schema');
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, 'plugin.schema.json'),
    `${JSON.stringify(schema, null, 2)}\n`,
  );
  console.log(`Wrote schema/plugin.schema.json from API spec ${version}`);
} catch (error) {
  console.error(error.message);
  // after `pnpm install`, a missing submodule should not fail the install
  if (!process.argv.includes('--optional')) process.exit(1);
}
