// Renders the live desktop in the proposed 4:3 mode (black surround, no monitor) with the "bad quality photo" filter
// at four strengths and saves PNGs to docs/previews/filter-43/. A look-and-feel preview, not part of the test suite.
// Usage: npm run build && node tools/preview-filter.mjs
import { mkdir } from 'node:fs/promises';
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const OUT = 'docs/previews/filter-43';
await mkdir(OUT, { recursive: true });

// Each preset is plain CSS: a filter chain on the screen wrapper, a grain overlay and a vignette.
const PRESETS = {
  off: { filter: 'none', grain: 0, vignette: 0 },
  light: { filter: 'blur(0.4px) contrast(0.95) saturate(0.85) brightness(0.97)', grain: 0.1, vignette: 0.25 },
  medium: { filter: 'blur(0.7px) contrast(0.9) saturate(0.72) brightness(0.92)', grain: 0.18, vignette: 0.4 },
  heavy: { filter: 'blur(1.1px) contrast(0.85) saturate(0.6) brightness(0.85) sepia(0.12)', grain: 0.28, vignette: 0.55 },
};

const server = await startServer();
const browser = await launch();
const { page, frame } = await openDesktop(browser, server.base, { width: 1920, height: 1080 });

// Give the screenshot some content: the app, plus a second window so small text is visible.
await frame.evaluate(() => window.win98.open('centaury-sentinel', { x: 40, y: 30 }));
await frame.evaluate(() => window.win98.open('explorer', { path: 'C:/', x: 330, y: 150 }));
await page.waitForTimeout(800);

// Switch the outer page to the 4:3 layout: no backdrop, desktop scaled to the largest 4:3 box.
await page.evaluate(() => {
  const vw = innerWidth;
  const vh = innerHeight;
  const s = Math.min(vw / 800, vh / 600);
  const boxW = 800 * s;
  const boxH = 600 * s;
  document.body.style.background = '#000';
  const stage = document.getElementById('stage');
  stage.style.cssText = `position:absolute;left:0;top:0;width:${vw}px;height:${vh}px;transform:none;visibility:visible;background:#000`;
  document.getElementById('backdrop').hidden = true;
  const screen = document.getElementById('screen');
  screen.style.cssText = `position:absolute;left:${(vw - boxW) / 2}px;top:${(vh - boxH) / 2}px;width:${boxW}px;height:${boxH}px;overflow:hidden;background:#000`;
  const os = document.getElementById('os');
  os.style.left = '0px';
  os.style.top = '0px';
  os.style.transform = `scale(${s})`;

  // Grain: tiling SVG noise blended over the picture. Vignette: radial gradient. Both ignore the pointer.
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>";
  const grain = document.createElement('div');
  grain.id = 'preview-grain';
  grain.style.cssText = `position:absolute;inset:0;pointer-events:none;background:url("data:image/svg+xml;utf8,${svg}");mix-blend-mode:overlay;opacity:0`;
  const vignette = document.createElement('div');
  vignette.id = 'preview-vignette';
  vignette.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.85) 100%)';
  screen.append(grain, vignette);
});

for (const [name, p] of Object.entries(PRESETS)) {
  await page.evaluate((preset) => {
    document.getElementById('screen').style.filter = preset.filter;
    document.getElementById('preview-grain').style.opacity = String(preset.grain);
    document.getElementById('preview-vignette').style.opacity = String(preset.vignette);
  }, p);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('saved', `${OUT}/${name}.png`);
}

// Does the filter reach content inside the iframe? Compare a pixel region between off and heavy.
await browser.close();
server.close();
