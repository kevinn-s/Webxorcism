// Starts the Vite dev server in-process, requests the desktop and the app files, then shuts it down.
// Proves `npm run dev` serves the vendored desktop and the app mounted inside it, with correct types and no path escapes.
// Requests are sent with node:http so encoded dot segments (%2e%2e) reach the server untouched (fetch would normalize them).
import http from 'node:http';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 0 }, logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
await server.listen();
const { port } = server.httpServer.address();

const get = (path) =>
  new Promise((resolve, reject) => {
    http.get({ host: 'localhost', port, path }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] ?? '' }));
    }).on('error', reject);
  });

const cases = [
  ['/', 200, 'text/html'],
  ['/desktop/index.html', 200, 'text/html'],
  ['/desktop/packages/centaury-sentinel/index.js', 200, 'javascript'],
  ['/desktop/packages/centaury-sentinel/styles.css', 200, 'css'],
  ['/desktop/packages/centaury-sentinel/views/search.js', 200, 'javascript'],
  ['/desktop/packages/ui/index.js', 200, 'javascript'],
  ['/desktop/packages/story/index.js', 200, 'javascript'],
  ['/desktop/packages/story/events.js', 200, 'javascript'],
  ['/desktop/packages/centaury-sentinel/nope.js', 404, null],
  ['/desktop/packages/centaury-sentinel/%2e%2e/%2e%2e/main.js', 403, null],
  ['/desktop/packages/centaury-sentinel/..%2f..%2fmain.js', 403, null],
  ['/desktop/%2e%2e/package.json', 403, null],
];
let failed = 0;
for (const [path, status, type] of cases) {
  const res = await get(path);
  const ok = res.status === status && (!type || res.type.includes(type));
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${res.status} ${path}${type ? ' ' + res.type : ''}`);
}
await server.close();
console.log(failed ? `${failed} failed` : 'Dev server serves the desktop and the app correctly, and refuses path escapes.');
process.exit(failed ? 1 : 0);
