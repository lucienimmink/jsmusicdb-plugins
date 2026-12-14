/**
 * Serves one plugin's folder with CORS, so a JSMusicDB dev server can load
 * it without uploading a zip:
 *
 *   pnpm dev hello-world
 *
 * then, in the console of JSMusicDB's `pnpm start`:
 *
 *   await loadPlugin('http://localhost:5174/')
 *
 * Nothing is cached: call loadPlugin() again after a change.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pluginsDir } from './plugins.mjs';

const folder = process.argv[2];
if (!folder) {
  console.error(
    'Usage: pnpm dev <plugin folder>, such as pnpm dev hello-world',
  );
  process.exit(1);
}
const base = path.join(pluginsDir, path.basename(folder));
const port = Number(process.env.PORT ?? 5174);

const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown',
};

createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Cache-Control', 'no-store');
  const url = new URL(request.url, 'http://localhost');
  const file = path.join(base, decodeURIComponent(url.pathname));
  const type = types[path.extname(file).toLowerCase()];
  if (!file.startsWith(base + path.sep) || !type) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': type }).end(body);
    console.log(`200 ${url.pathname}`);
  } catch {
    response.writeHead(404).end();
    console.log(`404 ${url.pathname}`);
  }
}).listen(port, () => {
  console.log(
    `Serving plugins/${path.basename(folder)} on http://localhost:${port}/`,
  );
  console.log(
    `In JSMusicDB's console: await loadPlugin('http://localhost:${port}/')`,
  );
});
