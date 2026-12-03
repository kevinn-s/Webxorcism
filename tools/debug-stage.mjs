// Developer aid: open one stage jump in the built dist-stage/ and print console messages, page errors, and the
// value of an optional expression evaluated in the page after a few seconds.
// `node tools/debug-stage.mjs <checkpoint-id> ["expression"]` (run `npm run test:stage` first so dist-stage/ exists).
import { resolve } from 'node:path';
import { launch, startServer } from './lib/e2e-harness.mjs';

const id = process.argv[2] ?? 's1-freeze';
const expression = process.argv[3] ?? 'window.__webxorcism?.applied ?? null';
const server = await startServer({ dist: resolve('dist-stage') });
const browser = await launch();
try {
  const page = await browser.newPage();
  page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text()));
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack ?? e.message));
  await page.goto(`${server.base}?stage=${encodeURIComponent(id)}`);
  await page.waitForTimeout(6000);
  console.log('result:', JSON.stringify(await page.evaluate(`(() => { try { return ${expression}; } catch (e) { return 'threw: ' + e.message; } })()`)));
} finally {
  await browser.close();
  server.close();
}
