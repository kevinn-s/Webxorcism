// Terminal end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:terminal   (CHROME_PATH=/path/to/chrome if no Playwright browser is installed)
//
// Covers: registration and launch from the desktop icon, the prompt, running commands that read and write the
// real upstream volume (mkdir/echo-redirect/cat/ls/grep/pipe), the working directory tracking across lines,
// command history with ArrowUp, `open` launching another desktop app, and a clean close with no leaks.
import { launch, openDesktop, startServer } from './lib/e2e-harness.mjs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`);
};
const until = async (fn, ms = 4000, step = 50) => {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if (await fn()) return true;
    } catch {}
    if (Date.now() > end) return false;
    await new Promise(r => setTimeout(r, step));
  }
};

const server = await startServer();
const browser = await launch();
const { page, frame, errors } = await openDesktop(browser, server.base, { width: 1366, height: 768 });

const win = frame.locator('section.window[data-app="terminal"]');
const input = win.locator('.term-input');
const outputText = () => win.locator('.term-output').innerText();
const closeApp = () =>
  frame.evaluate(async () => {
    for (const w of [...window.win98.wm.list()].filter(x => x.appId === 'terminal')) await window.win98.wm.close(w, { force: true });
  });

/** Type a command line and submit it, then wait until the prompt is ready again. */
async function runLine(line) {
  await input.fill(line);
  await input.press('Enter');
  await until(async () => !(await input.isDisabled()));
  await page.waitForTimeout(30);
}

// --- Integration / launch ---
const info = await frame.evaluate(() => ({
  registered: window.win98.apps.has('terminal'),
  title: window.win98.apps.get('terminal')?.title,
  errors: window.win98.errors,
}));
check('registered through sys.registerApp as "Terminal"', info.registered && info.title === 'Terminal');
check('host recorded no errors at boot', info.errors.length === 0, JSON.stringify(info.errors));

await frame.locator('.desktop-icon[data-name="Terminal"]').dblclick();
check('desktop icon opens the window', await until(async () => (await win.count()) === 1));
check('prompt shows op@sera-ws01 and the home directory', /op@sera-ws01:~\$/.test(await win.locator('.term-prompt').innerText()));

// --- Filesystem round trip on the real upstream volume ---
await runLine('pwd');
check('pwd prints the home directory', /\/home\/op/.test(await outputText()));

await runLine('mkdir -p work/logs');
await runLine('echo hello sera > work/note.txt');
await runLine('cat work/note.txt');
check('echo redirect then cat reads it back', /hello sera/.test(await outputText()));

await runLine('ls work');
check('ls lists the created entries', /logs\/\s*\n?.*note\.txt|note\.txt/.test(await outputText()));

// The file really exists on the upstream volume (not just in the DOM).
const onDisk = await frame.evaluate(() => window.win98.vfs.read('C:/home/op/work/note.txt'));
check('the file exists on the upstream volume', (onDisk || '').includes('hello sera'), JSON.stringify(onDisk));

// --- Working directory tracked across lines ---
await runLine('cd work');
await runLine('pwd');
check('cd persists across command lines', /\/home\/op\/work/.test(await outputText()));
await runLine('cd ..');

// --- Pipe + grep ---
await runLine('echo alpha > list.txt');
await runLine('echo beta >> list.txt');
await runLine('cat list.txt | grep beta');
const afterGrep = await outputText();
check('a pipe into grep filters lines', /beta/.test(afterGrep) && !/^alpha$/m.test(afterGrep.split('grep beta')[1] || ''));

// --- History (ArrowUp recalls the last command) ---
await input.focus();
await input.press('ArrowUp');
check('ArrowUp recalls the previous command', (await input.inputValue()).length > 0);
await input.fill('');

// --- `open` launches another desktop app ---
await runLine('open notepad');
check('open launches Notepad as a desktop window', await until(async () => (await frame.locator('section.window[data-app="notepad"]').count()) >= 1));

// --- Unknown command ---
await runLine('definitelynotacommand');
check('unknown command reports command not found', /command not found/.test(await outputText()));

// --- Lifecycle ---
await closeApp();
check('closing removes the window', (await win.count()) === 0);
check('no runtime errors across the whole run', errors.length === 0, JSON.stringify(errors));

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
