// Stage scenarios (Core Req 13.8, S16, S18).
// `npm run test:stage`          build a stage-enabled copy to dist-stage/ and run every scenario in checkpoint order
// `npm run test:stage -- <id>`  run only the scenario that starts at checkpoint <id>
//
// A scenario is `tests/stages/<name>.scenario.mjs` exporting { checkpoint, reaches?, steps?, expect? }.
// It passes only if, after its steps, the game state covers the resolved checkpoint it `reaches`: every flag
// with the same value, and every file present on the stage volume with the same content.
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { desktopFrame, launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const only = process.argv[2];
const outDir = resolve('dist-stage');
process.env.VITE_ENABLE_STAGES = '1';
await build({ logLevel: 'warn', build: { outDir, emptyOutDir: true } });

const dir = resolve('tests/stages');
const scenarios = [];
for (const f of readdirSync(dir).filter((n) => n.endsWith('.scenario.mjs'))) {
  const mod = (await import(pathToFileURL(resolve(dir, f)).href)).default;
  scenarios.push({ file: f, ...mod });
}

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};

const server = await startServer({ dist: outDir });
const browser = await launch();
try {
  /** Open a stage jump and wait until the checkpoint has been applied to the desktop. */
  const jump = async (id, opts = {}) => {
    const d = await openDesktop(browser, `${server.base}?stage=${encodeURIComponent(id)}`, opts);
    await d.page.waitForFunction(() => window.__webxorcism?.applied, null, { timeout: 15000 });
    return d;
  };
  /** Jump again in the same page, so storage (localStorage, IndexedDB) carries over from the earlier run. */
  const rejump = async (page, id) => {
    await page.goto(`${server.base}?stage=${encodeURIComponent(id)}`);
    const frame = await desktopFrame(page);
    await page.waitForFunction(() => window.__webxorcism?.applied, null, { timeout: 15000 });
    return { page, frame };
  };

  // Order scenarios by their checkpoint's order, read from the stage build itself.
  const probe = await jump('desktop');
  const order = await probe.page.evaluate(() => Object.fromEntries(window.__webxorcism.checkpoints.list.map((c) => [c.id, c.order])));
  await probe.page.close();
  const selected = scenarios
    .filter((s) => !only || s.checkpoint === only)
    .sort((a, b) => (order[a.checkpoint] ?? 1e9) - (order[b.checkpoint] ?? 1e9));
  if (only && !selected.length) check(`a scenario starts at ${only}`, false);

  for (const sc of selected) {
    console.log(`\n# ${sc.file} (from ${sc.checkpoint}${sc.reaches ? ` to ${sc.reaches}` : ''})`);
    if (!(sc.checkpoint in order)) {
      check(`${sc.file}: checkpoint ${sc.checkpoint} exists`, false);
      continue;
    }
    const d = await jump(sc.checkpoint);
    const ctx = { ...d, server, browser, check: (name, ok, detail) => check(`${sc.file}: ${name}`, ok, detail), jump, rejump };
    const applied = await d.page.evaluate(() => window.__webxorcism.applied);
    ctx.check('checkpoint applied without problems', applied.id === sc.checkpoint && applied.problems.length === 0, applied.problems.join('; '));
    if (sc.steps) await sc.steps(ctx);
    if (sc.expect) await sc.expect(ctx);
    if (sc.reaches) {
      const cover = await d.page.evaluate(() => {
        const s = window.__webxorcism.store.getState();
        return { flags: s.flags };
      });
      const resolved = await d.page.evaluate((id) => window.__webxorcism.checkpoints.resolve(id), sc.reaches);
      if (!resolved.ok) {
        ctx.check(`reaches ${sc.reaches}: checkpoint resolves`, false);
      } else {
        const missing = Object.entries(resolved.value.flags).filter(([k, v]) => cover.flags[k] !== v);
        ctx.check(`covers the flags of ${sc.reaches}`, missing.length === 0, missing.map(([k, v]) => `${k}=${JSON.stringify(v)} got ${JSON.stringify(cover.flags[k])}`).join(', '));
        // The scenario may have navigated (a re-jump), so look up the current desktop frame.
        const current = await desktopFrame(d.page);
        const files = await current.evaluate((map) => {
          const out = [];
          for (const [p, content] of Object.entries(map)) {
            const e = window.win98.vfs.stat('C:' + p);
            if (!e || e.content !== content) out.push(p);
          }
          return out;
        }, resolved.value.files);
        ctx.check(`covers the files of ${sc.reaches}`, files.length === 0, files.join(', '));
      }
    }
    ctx.check('no page errors', d.errors.length === 0, d.errors.join(' | '));
    await d.page.close();
  }
} catch (e) {
  check('run completed', false, e?.stack ?? String(e));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
