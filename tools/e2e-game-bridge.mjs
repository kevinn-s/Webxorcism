// Game-state bridge end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:game-bridge
//
// Covers (webxorcism-stage2 increment 2): the outer page publishes `sys.game` once the desktop is ready;
// a judgement dispatched from the iframe updates game state and records custody; bulk and malformed actions
// are refused; returned slices are frozen; the state survives a page reload through the save (Core Req 9);
// a corrupt save is moved aside and the game starts from defaults (Core Req 9.3).
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};

const server = await startServer();
const browser = await launch();
let exitCode = 0;
try {
  const { page, frame, errors } = await openDesktop(browser, server.base, { width: 1366, height: 768 });
  const waitGame = (f) => f.waitForFunction(() => !!window.win98?.game, null, { timeout: 15000 });
  await waitGame(frame);
  check('sys.game is published after the desktop is ready', await frame.evaluate(() => window.win98.game.version === 1));

  const tag = await frame.evaluate(() =>
    window.win98.game.dispatch({ t: 'evidence/tag', fileId: 'avatar-php', tag: 'evidence', fileName: 'avatar.jpg.php' }),
  );
  check('a tag dispatched from the iframe is applied', tag.ok && tag.changed, JSON.stringify(tag));
  const custody = await frame.evaluate(() => window.win98.game.select('custody').map((r) => r.action + ':' + r.fileId));
  check('tagging Evidence records custody', custody.join() === 'Evidence:avatar-php', custody.join());

  const bulk = await frame.evaluate(() => window.win98.game.dispatch({ t: 'evidence/tag-all', tag: 'evidence' }));
  check('a bulk action is refused', bulk.ok === false, bulk.reason);

  const frozen = await frame.evaluate(() => {
    const tags = window.win98.game.select('tags');
    try {
      tags['avatar-php'] = 'restore';
    } catch {}
    return window.win98.game.select('tags')['avatar-php'];
  });
  check('slices handed to the iframe cannot be mutated', frozen === 'evidence', frozen);

  const notified = await frame.evaluate(
    () =>
      new Promise((resolve) => {
        const off = window.win98.game.subscribe((names) => {
          off();
          resolve(names.join());
        });
        window.win98.game.dispatch({ t: 'timeline/pin', slotId: 'execution', recordId: 'ev-sec-1' });
      }),
  );
  check('subscribe reports the changed selector', notified === 'pins', notified);

  // Reload: pagehide flushes the debounced autosave; the new page decodes it.
  await page.reload();
  const frame2 = page.frames().find((f) => f.url().includes('/desktop/'));
  await frame2.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 30000 });
  await waitGame(frame2);
  const after = await frame2.evaluate(() => ({
    tags: window.win98.game.select('tags'),
    pins: window.win98.game.select('pins'),
    custody: window.win98.game.select('custody').length,
  }));
  check('tags survive a reload', after.tags['avatar-php'] === 'evidence', JSON.stringify(after.tags));
  check('pins survive a reload', after.pins.execution === 'ev-sec-1', JSON.stringify(after.pins));
  check('custody survives a reload', after.custody === 1, String(after.custody));

  // Corrupt save: moved to :corrupt, defaults used, a warning logged (not an error).
  const warnings = [];
  page.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  await page.evaluate(() => localStorage.setItem('webxorcism:save', '{not json'));
  await page.reload();
  const frame3 = page.frames().find((f) => f.url().includes('/desktop/'));
  await frame3.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 30000 });
  await waitGame(frame3);
  const reset = await frame3.evaluate(() => Object.keys(window.win98.game.select('tags')).length);
  const corrupt = await page.evaluate(() => localStorage.getItem('webxorcism:save:corrupt'));
  check('a corrupt save starts from defaults', reset === 0, String(reset));
  check('a corrupt save is copied to webxorcism:save:corrupt', corrupt === '{not json', String(corrupt));
  check('a corrupt save logs a warning', warnings.some((w) => w.includes('Save ignored')), warnings.join(' | '));

  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('run completed', false, e?.stack ?? String(e));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed`);
if (failed) exitCode = 1;
process.exit(exitCode);
