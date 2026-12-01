// S17: a production build ignores ?stage= (Core Req 13.5).
// Usage: npm run build && npm run e2e:stage-prod
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};

const server = await startServer();
const browser = await launch();
try {
  const { page, frame, errors } = await openDesktop(browser, `${server.base}?stage=s2-safe-mode`);
  await frame.waitForFunction(() => !!window.win98?.game, null, { timeout: 15000 });
  check('no test hook in production', await page.evaluate(() => typeof window.__webxorcism === 'undefined'));
  const flags = await page.evaluate(() => Object.keys(localStorage));
  check('no stage storage key is created', !flags.some((k) => k.startsWith('webxorcism-stage')), flags.join(','));
  check('the desktop uses the normal volume database', !frame.url().includes('db='), frame.url());
  const tags = await frame.evaluate(() => window.win98.game.select('tags'));
  check('the game starts as a normal session', Object.keys(tags).length === 0);
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('run completed', false, e?.stack ?? String(e));
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
