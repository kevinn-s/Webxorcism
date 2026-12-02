// HUD end-to-end check (webxorcism-stage2 increment 7, task 7.6), in Chromium against a stage-enabled build.
// Usage: npm run e2e:hud   (builds dist-stage/ itself; CHROME_PATH=/path/to/chrome if no Playwright browser)
//
// At 1920x1080, 1366x768 and 440x320, starting at the Safe Mode checkpoint (monitor mode):
// - narration, then the banner (title only, in the skin slot), then the tracker, in that order;
// - every HUD box stays inside the viewport, off the monitor screen and clear of the other boxes;
// - a click on the desktop reaches the desktop, not the HUD;
// - the hint action opens exactly one tier; a right pin makes a bark subtitle;
// - no count such as "3/6" appears; contrast is at least 4.5:1;
// - Crimson Pro loads from our own origin and the page logs no CSP violation (checked after the font loads).
import { resolve } from 'node:path';
import { build } from 'vite';
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const outDir = resolve('dist-stage');
process.env.VITE_ENABLE_STAGES = '1';
await build({ logLevel: 'warn', build: { outDir, emptyOutDir: true } });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};

/** Record CSP violations from the first byte, before any script of ours runs. */
const recordCsp = () => {
  window.__cspViolations = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
};

const server = await startServer({ dist: outDir });
const browser = await launch();
try {
  for (const [width, height] of [[1920, 1080], [1366, 768], [440, 320]]) {
    const at = `${width}x${height}`;
    const d = await openDesktop(browser, `${server.base}?stage=s2-safe-mode`, { width, height, init: recordCsp });
    const { page, frame, errors, toPage } = d;
    await page.waitForFunction(() => window.__webxorcism?.applied && document.getElementById('hud'), null, { timeout: 15000 });
    const advance = async (ms) => {
      await page.evaluate((n) => window.__webxorcism.time.advance(n), ms);
      await page.evaluate(() => window.__webxorcism.hud().render());
    };
    const visible = (id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && !e.hidden && e.getBoundingClientRect().width > 0; }, id);
    const rectOf = (id) => page.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, id);
    const screen = await page.evaluate(() => { const r = document.getElementById('screen').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    const inside = (r) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.width <= width + 0.5 && r.y + r.height <= height + 0.5;
    const hits = (a, b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
    const shown = {};

    // 1. Narration first.
    const sub1 = await page.evaluate(() => ({ kind: document.getElementById('hud-subtitle').dataset.kind, text: document.querySelector('#hud-subtitle .hud-line').textContent }));
    check(`${at}: the narration plays first`, (await visible('hud-subtitle')) && sub1.kind === 'narration' && sub1.text.startsWith('The Security log survived.'), sub1.text.slice(0, 40));
    check(`${at}: the banner and tracker wait for the narration`, !(await visible('hud-banner')) && !(await visible('hud-tracker')));
    shown.subtitle = await rectOf('hud-subtitle');

    // 2. Then the banner: the title only, in the banner-skin slot.
    await advance(20000);
    const banner = await page.evaluate(() => {
      const skin = document.querySelector('#hud-banner [data-slot="banner-skin"]');
      return { title: skin?.querySelector('.title')?.textContent, children: skin ? skin.children.length : -1, text: document.getElementById('hud-banner').textContent.trim() };
    });
    check(`${at}: the banner shows the objective title only, in the banner-skin slot`, (await visible('hud-banner')) && banner.title === 'Rebuild what happened' && banner.children === 1 && banner.text === 'Rebuild what happened', JSON.stringify(banner));
    check(`${at}: the banner has no label or badge`, !/new objective/i.test(banner.text));
    shown.banner = await rectOf('hud-banner');

    // 3. The banner dismisses itself after 4 s, then the tracker shows.
    // The HUD clock is real time plus the offset, so leave room for the real time these checks take.
    await advance(3000);
    check(`${at}: the banner is still up before 4 s`, await visible('hud-banner'));
    await advance(1100);
    check(`${at}: the banner dismisses itself after 4 s`, !(await visible('hud-banner')));
    const tracker = await page.evaluate(() => ({
      title: document.querySelector('#hud-tracker h2').textContent,
      rows: [...document.querySelectorAll('#hud-tracker > ul > li')].map((li) => li.dataset.status),
      boxes: document.querySelectorAll('#hud-tracker li .box').length,
      text: document.getElementById('hud-tracker').textContent,
      icons: document.querySelectorAll('#hud-tracker h2 *').length,
    }));
    check(`${at}: the tracker shows the objective name and one row per item, with a checkbox`, (await visible('hud-tracker')) && tracker.title === 'Rebuild what happened' && tracker.rows.join() === 'open' && tracker.boxes === 1, JSON.stringify(tracker.rows));
    check(`${at}: the tracker header is text only`, tracker.icons === 0);
    check(`${at}: no numeric progress anywhere`, !/\d+\s*\/\s*\d+/.test(tracker.text) && !/\d+\s*(of|out of)\s*\d+/i.test(tracker.text));
    shown.tracker = await rectOf('hud-tracker');
    // Text must wrap inside the box, not run past its right edge and get clipped.
    const clipCheck = async (when) => {
      const clipped = await page.evaluate(() => {
        const box = document.getElementById('hud-tracker');
        const edge = box.getBoundingClientRect().right;
        const over = [...box.querySelectorAll('h2, .goal, .hint, .hints li, .state')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > edge + 0.5);
        return { scroll: box.scrollWidth - box.clientWidth, over: over.map((e) => e.className || e.tagName) };
      });
      check(`${at}: tracker text wraps inside its box ${when}`, clipped.scroll <= 1 && clipped.over.length === 0, JSON.stringify(clipped));
    };
    await clipCheck('(nothing clipped on the right)');

    // 4. Geometry: inside the viewport, off the screen, clear of each other.
    for (const [name, r] of Object.entries(shown)) {
      check(`${at}: ${name} stays inside the viewport`, inside(r), JSON.stringify(r));
      check(`${at}: ${name} does not cover the monitor screen`, !hits(r, screen));
    }
    const names = Object.keys(shown);
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) check(`${at}: ${names[i]} and ${names[j]} do not overlap`, !hits(shown[names[i]], shown[names[j]]));

    // 5. Pointer: the desktop gets clicks, the subtitle area does not catch them.
    const [cx, cy] = toPage(400, 300);
    const target = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [cx, cy]);
    check(`${at}: a click on the desktop reaches the desktop`, target === 'os', target);
    const subCentre = [shown.subtitle.x + shown.subtitle.width / 2, shown.subtitle.y + shown.subtitle.height / 2];
    const underSub = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('#hud-subtitle') === null, subCentre);
    check(`${at}: the subtitle does not take pointer input`, underSub);

    // 6. The hint action opens exactly one tier.
    await page.click('#hud-tracker li[data-item="tl-1"] .hint');
    await page.evaluate(() => window.__webxorcism.hud().render());
    const hint = await page.evaluate(() => ({ tier: window.__webxorcism.store.getState().game.hints['tl-1'], shown: document.querySelectorAll('#hud-tracker li[data-item="tl-1"] .hints li').length }));
    check(`${at}: the hint action opens one tier`, hint.tier === 1 && hint.shown === 1, JSON.stringify(hint));
    // Open all three tiers (the longest text, with command spans) and check nothing is clipped.
    for (let i = 0; i < 2; i++) await page.click('#hud-tracker li[data-item="tl-1"] .hint');
    await page.evaluate(() => window.__webxorcism.hud().render());
    await clipCheck('with all hint tiers open');

    // 7. A right pin makes an uneasy bark subtitle (wording untouched; we only check it is the scripted line).
    await frame.evaluate(() => window.win98.game.dispatch({ t: 'timeline/pin', slotId: 'initial-access', recordId: 'ev-sec-528-attacker' }));
    await advance(10);
    const bark = await page.evaluate(() => ({ kind: document.getElementById('hud-subtitle').dataset.kind, text: document.querySelector('#hud-subtitle .hud-line').textContent }));
    check(`${at}: a right pin shows its bark as a subtitle`, bark.kind === 'bark' && bark.text.startsWith('Okay, this is weird.'), bark.text.slice(0, 50));

    // 8. Font and CSP, checked after the font has loaded.
    const font = await page.evaluate(async () => {
      await document.fonts.ready;
      await document.fonts.load('600 16px "Crimson Pro"');
      const faces = [...document.fonts].filter((f) => f.family.replaceAll('"', '') === 'Crimson Pro');
      return {
        loaded: document.fonts.check('600 16px "Crimson Pro"') && faces.some((f) => f.status === 'loaded'),
        family: getComputedStyle(document.getElementById('hud')).fontFamily,
        sameOrigin: performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.woff2')).every((e) => new URL(e.name).origin === location.origin),
        desktopFont: getComputedStyle(document.getElementById('os')).fontFamily,
      };
    });
    check(`${at}: Crimson Pro loads from our own origin`, font.loaded && font.sameOrigin && /Crimson Pro/.test(font.family), font.family);
    const desktopFamily = await frame.evaluate(() => getComputedStyle(document.body).fontFamily);
    check(`${at}: the desktop keeps its own font`, !/Crimson Pro/.test(desktopFamily), desktopFamily);
    const csp = await page.evaluate(() => window.__cspViolations);
    check(`${at}: no CSP violation after the font loads`, csp.length === 0, csp.join(' | '));

    // 9. Contrast of the tracker text, against its panel laid over white (the worst case).
    const contrast = await page.evaluate(() => {
      const parse = (s) => s.match(/[\d.]+/g).map(Number);
      const lum = ([r, g, b]) => {
        const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const t = document.getElementById('hud-tracker');
      const ink = parse(getComputedStyle(t).color);
      const [r, g, b, a = 1] = parse(getComputedStyle(t).backgroundColor);
      const over = [r, g, b].map((c) => c * a + 255 * (1 - a));
      const [hi, lo] = [lum(ink), lum(over)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    });
    check(`${at}: tracker text contrast is at least 4.5:1`, contrast >= 4.5, contrast.toFixed(2));

    check(`${at}: no page errors`, errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // Reduced motion: the banner and tracker do not animate.
  const d = await openDesktop(browser, `${server.base}?stage=s2-safe-mode`, { width: 1366, height: 768 });
  await d.page.emulateMedia({ reducedMotion: 'reduce' });
  await d.page.waitForFunction(() => window.__webxorcism?.applied && document.getElementById('hud'), null, { timeout: 15000 });
  const anim = await d.page.evaluate(() => ({ banner: getComputedStyle(document.getElementById('hud-banner')).animationName, tracker: getComputedStyle(document.getElementById('hud-tracker')).animationName }));
  check('reduced motion: no fade on the banner or the tracker', anim.banner === 'none' && anim.tracker === 'none', JSON.stringify(anim));
  await d.page.close();
} catch (e) {
  check('run completed', false, e?.stack ?? String(e));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
