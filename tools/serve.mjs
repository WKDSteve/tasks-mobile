// A static server for the browser tests: serves one built folder on 127.0.0.1 with the hub's headers (the CSP of
// tools/csp.mjs, nosniff, no referrer, no store). Loopback only; a path outside the folder is a 404.
//
//   node tools/serve.mjs <folder> <port> [shell]   (`shell`: the policy of the build for the Tauri shell, and the
//                                                   stand-in e2e/vault-part.js for the part that shell brings)

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { PERMISSIONS, POLICY, SHELL_POLICY } from './csp.mjs';

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
};

const root = resolve(process.argv[2] ?? 'dist-fake');
const port = Number(process.argv[3] ?? '4317');
if (!Number.isInteger(port) || port <= 0) throw new Error(`bad port: ${process.argv[3]}`);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  let path = decodeURIComponent(url.pathname);
  if (path.endsWith('/')) path += 'index.html';
  const part = process.argv[4] === 'shell' && path === '/vault/vault.js';
  const file = part ? resolve('e2e/vault-part.js') : normalize(join(root, path));
  const headers = {
    'Content-Security-Policy': process.argv[4] === 'shell' ? SHELL_POLICY : POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': PERMISSIONS,
  };
  if (request.method !== 'GET' || (!part && file !== root && !file.startsWith(root + sep))) {
    response.writeHead(404, headers).end();
    return;
  }
  // The build for the shell names no icon, so Chrome asks for this one by itself; a WebView of an app does not.
  if (process.argv[4] === 'shell' && url.pathname === '/favicon.ico') {
    response.writeHead(204, headers).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404, headers).end();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`serving ${root} on http://127.0.0.1:${port}/`);
});
