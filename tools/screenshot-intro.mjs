// Developer aid: screenshot the title screen at several window shapes. Needs `dist/` (`npm run build`).
// `node tools/screenshot-intro.mjs [out-dir]`
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, startServer } from './lib/e2e-harness.mjs';

const out = resolve(process.argv[2] ?? '/tmp/shots');
mkdirSync(out, { recursive: true });
const server = await startServer({ dist: resolve('dist') });
const browser = await launch();
try {
  for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 1024], [2560, 1080], [768, 1024], [440, 320]]) {
    // Reduced motion shows the title at once and keeps the prompt steady, so the shot is the same every time.
    const page = await browser.newPage({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await page.goto(server.base);
    await page.waitForSelector('#intro.is-title', { timeout: 15000 });
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const r = (id) => document.getElementById(id).getBoundingClientRect().toJSON();
      const start = document.getElementById('intro-start');
      const cs = getComputedStyle(start);
      return { art: r('intro-art'), start: r('intro-start'), opacity: cs.opacity, color: cs.color, font: cs.fontSize + ' ' + cs.fontFamily.slice(0, 30), display: cs.display, visibility: cs.visibility };
    });
    await page.screenshot({ path: `${out}/intro-${w}x${h}.png` });
    console.log(`${w}x${h}`, JSON.stringify({ prompt: [Math.round(info.start.x + info.start.width / 2), Math.round(info.start.y), Math.round(info.start.width), Math.round(info.start.height)], art: [Math.round(info.art.width), Math.round(info.art.height)], opacity: info.opacity, color: info.color, font: info.font, display: info.display, visibility: info.visibility }));
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
