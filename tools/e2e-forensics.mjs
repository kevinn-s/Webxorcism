// Forensic Viewer end-to-end check, run against the production build inside the real Win98 desktop.
// Usage: npm run build && npm run e2e:forensics   (CHROME_PATH=/path/to/chrome if no Playwright browser is installed)
//
// Covers the Autopsy-style layout: the read-only banner and the five toolbar buttons; the empty Tree Viewer until
// Add Data Source > Local Disk (C:) [Read-Only]; the tree sections and By Extension counts; the Result Viewer
// columns; the six Content Viewer tabs (Hex MZ catch, Text, Application jumpscare, File Metadata, Annotations,
// Previous Versions compare); tagging with chain of custody; Generate Report; and the Phase 3 export to
// E:\Recovered\ with manifest.txt. Ends with a close that asserts no errors.
import { readFileSync } from 'node:fs';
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
const { page, frame, errors } = await openDesktop(browser, server.base, { width: 1680, height: 1050 });

const win = frame.locator('section.window[data-app="forensics"]');
const dialog = frame.locator('section.window:has(.fv-dialog)');
const rows = () => win.locator('.fv-table tbody tr');
const names = () => rows().locator('.fv-name-text').allInnerTexts();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const node = label => win.locator('.fv-tree-label', { hasText: new RegExp('^' + escapeRe(label) + '$') });
const item = key => win.locator(`.fv-tree-item[data-key="${key}"]`);
const keyOf = label => (['Restore', 'Quarantine', 'Evidence'].includes(label) ? `bin-${label.toLowerCase()}` : `ext-${label}`);
const tab = name => win.locator('.fv-tab', { hasText: new RegExp('^' + escapeRe(name) + '$') });
const row = name => rows().filter({ hasText: name });
const closeApp = () => frame.evaluate(async () => { for (const w of [...window.win98.wm.list()].filter(x => x.appId === 'forensics')) await window.win98.wm.close(w, { force: true }); });

// --- Integration / launch ---
const info = await frame.evaluate(() => ({ registered: window.win98.apps.has('forensics'), title: window.win98.apps.get('forensics')?.title, errors: window.win98.errors }));
check('registered through sys.registerApp as "Forensic Viewer"', info.registered && info.title === 'Forensic Viewer');
check('host recorded no errors at boot', info.errors.length === 0, JSON.stringify(info.errors));

await frame.locator('.desktop-icon[data-name="Forensic Viewer"]').dblclick();
check('desktop icon opens the window', await until(async () => (await win.count()) === 1));
check('menu bar present (File, Tag, View, Help)', JSON.stringify(await win.locator('.menu-bar > button').allInnerTexts()) === JSON.stringify(['File', 'Tag', 'View', 'Help']));

// --- Banner and toolbar ---
check('read-only banner shows the exact safety message', (await win.locator('.fv-banner').innerText()).includes('READ-ONLY MODE: active content blocked'));
const toolbarButtons = await win.locator('.fv-toolbar button').allInnerTexts();
check('toolbar has Add Data Source, the Date Range preset, Export Restore Bin and Generate Report only', JSON.stringify(toolbarButtons) === JSON.stringify(['Add Data Source', 'Nov 13\u201321, 2003', 'Export Restore Bin', 'Generate Report']), JSON.stringify(toolbarButtons));
check('toolbar has Date Range and Search controls', (await win.locator('.fv-tool-label', { hasText: 'Date Range' }).count()) === 1 && (await win.locator('.fv-search').count()) === 1);
const toolbarText = await win.locator('.fv-toolbar').innerText();
check('toolbar omits Images/Videos, Communications, Timeline, File Discovery and Close Case', !/Communications|Timeline|File Discovery|Close Case|Images\/Videos/.test(toolbarText));
check('status bar names the DFIR Toolkit CD-R media', (await win.locator('.fv-status-media').innerText()).includes('DFIR Toolkit CD-R'));

// --- Empty until a data source is added ---
check('Tree Viewer starts empty', (await win.locator('.fv-tree-item').count()) === 0);
check('result table shows the add-a-data-source hint', /Add Data Source/.test(await win.locator('.fv-empty').innerText()));
check('search, date range and Generate Report are disabled before a source is added', (await win.locator('.fv-search').isDisabled()) && (await win.locator('.fv-preset').isDisabled()) && (await win.locator('.fv-report').isDisabled()));

// --- Add Data Source dialog ---
await win.locator('.fv-add-source').click();
check('Add Data Source opens a modal dialog', await until(async () => (await dialog.count()) === 1));
check('the dialog offers Local Disk (C:) [Read-Only] and Add is disabled until it is chosen', (await dialog.locator('.fv-source-name').innerText()) === 'Local Disk (C:) [Read-Only]' && (await dialog.locator('.fv-dialog-ok').isDisabled()));
await dialog.locator('.fv-dialog-cancel').click();
check('Cancel closes the dialog and leaves the tree empty', (await dialog.count()) === 0 && (await win.locator('.fv-tree-item').count()) === 0);
await win.locator('.fv-add-source').click();
await dialog.locator('.fv-source-option').click();
check('choosing the disk enables Add', !(await dialog.locator('.fv-dialog-ok').isDisabled()));
await dialog.locator('.fv-dialog-ok').click();
check('Add loads the data source and closes the dialog', (await until(async () => (await node('Local Disk (C:) [Read-Only]').count()) === 1)) && (await dialog.count()) === 0);
check('Add Data Source is disabled once the disk is added', await win.locator('.fv-add-source').isDisabled());

// --- Tree Viewer structure ---
const roots = await win.locator('.fv-tree-item[aria-level="1"] .fv-tree-label').allInnerTexts();
check('tree roots are Data Sources, Views, Tags, Case', JSON.stringify(roots) === JSON.stringify(['Data Sources', 'Views', 'Tags', 'Case']), JSON.stringify(roots));
const treeText = await win.locator('.fv-tree').innerText();
check('tree omits By MIME Type, File Size and Results', !/By MIME Type|File Size|Results/.test(treeText));
check('tree has File Types > By Extension and Deleted Files under Views', (await node('File Types').count()) === 1 && (await node('By Extension').count()) === 1 && (await node('Deleted Files').count()) === 1);
const folderLabels = ['My Documents', 'My Pictures', 'My Music', 'uploads'];
check('the disk image lists its folders', (await Promise.all(folderLabels.map(l => node(l).count()))).every(n => n === 1));
const countOf = async label => Number((await item(keyOf(label)).locator('.fv-tree-count').innerText()).replace(/,/g, ''));
const categoryCounts = {};
for (const c of ['Images', 'Videos', 'Audio', 'Archives', 'Databases', 'Documents', 'Executable']) categoryCounts[c] = await countOf(c);
check('By Extension lists the seven categories with counts', JSON.stringify(categoryCounts) === JSON.stringify({ Images: 91, Videos: 0, Audio: 2, Archives: 0, Databases: 1, Documents: 19, Executable: 5 }), JSON.stringify(categoryCounts));
check('Tags bins show Restore, Quarantine and Evidence with counts', (await Promise.all(['Restore', 'Quarantine', 'Evidence'].map(l => item(keyOf(l)).locator('.fv-tree-count').count()))).every(n => n === 1));
check('Case has Chain of Custody', (await node('Chain of Custody').count()) === 1);

// Collapse / expand the disk image
await item('ds-disk').locator('.fv-twisty').click();
check('collapsing the disk image hides its folders', (await node('My Pictures').count()) === 0);
await item('ds-disk').locator('.fv-twisty').click();
check('expanding it shows them again', (await node('My Pictures').count()) === 1);

// --- Result Viewer columns ---
const headers = await win.locator('.fv-table thead .fv-th').allInnerTexts();
check('result columns use the Autopsy names', JSON.stringify(headers.map(t => t.trim())) === JSON.stringify(['Name', 'Location', 'Modified Time (+0700)', 'Created Time', 'Size', 'Status']), JSON.stringify(headers));
check('a compact Tag column is present', (await win.locator('.fv-table thead th.fv-col-tag').count()) === 1);

// --- Date range preset (default view is the whole disk image) ---
const allNames = await names();
check('date preset excludes the pre-window archive file', !allNames.includes('archive_2002_summary.txt'), allNames.join(','));
check('date preset keeps in-window files', allNames.includes('Q4_Financial_Report.doc'));
await node('Deleted Files').click();
await page.waitForTimeout(80);
const deleted = await names();
check('Deleted Files lists the attacker-deleted files with Status Deleted', deleted.length === 7 && deleted.includes('employee_SSNs.xlsx') && (await rows().locator('.fv-status-deleted').count()) === 7, deleted.join(','));

// --- Content Viewer tabs ---
const tabNames = await win.locator('.fv-tab').allInnerTexts();
check('content tabs match Autopsy order plus Previous Versions', JSON.stringify(tabNames) === JSON.stringify(['Hex', 'Text', 'Application', 'File Metadata', 'Annotations', 'Previous Versions']), JSON.stringify(tabNames));
check('Hex is the first tab and selected by default', (await tab('Hex').getAttribute('aria-selected')) === 'true');

// Timestomped, disguised executable: hidden by the date preset, found by extension, caught in Hex
await node('Images').click();
await page.waitForTimeout(80);
check('timestomped header_bg.png is hidden by the 13-21 date preset', !(await names()).includes('header_bg.png'));
await win.locator('.fv-date').first().fill('2003-11-01');
await win.locator('.fv-date').first().dispatchEvent('change');
await page.waitForTimeout(100);
check('widening the range lists it under Images (judged by its .png extension)', (await names()).includes('header_bg.png'));
await row('header_bg.png').click();
const hexFirst = await win.locator('.fv-hex-row').first().innerText();
check('Hex shows the MZ (4D 5A) header on the disguised .png', /4D 5A/.test(hexFirst), hexFirst.slice(0, 40));
check('Hex flags the signature mismatch', (await win.locator('.fv-hex-flag').count()) === 1);
await tab('Application').click();
check('Application blocks the preview of the disguised executable', /Preview blocked/.test(await win.locator('.fv-inspect-panel').innerText()));
await tab('File Metadata').click();
const meta = await win.locator('.fv-inspect-panel').innerText();
check('File Metadata shows hashes and MIME by extension vs content', /[0-9a-f]{32}/.test(meta) && /image\/png/.test(meta) && /application\/x-dosexec/.test(meta));

// Text tab: injected PHP
await node('Executable').click();
await page.waitForTimeout(80);
await row('avatar.jpg.php').click();
await tab('Text').click();
check('Text shows the raw injected PHP', /eval\(base64_decode/.test(await win.locator('.fv-preview-text').innerText()));
await tab('Application').click();
check('Application blocks scripts instead of running them', /Preview blocked/.test(await win.locator('.fv-inspect-panel').innerText()));

// Application tab: overwritten photo jumpscare and audio controls
await node('My Pictures').click();
await page.waitForTimeout(80);
await row('team_photo.jpg').click();
check('Application shows the overwritten-photo jumpscare', (await win.locator('.fv-jumpscare').count()) === 1);
await node('Audio').click();
await page.waitForTimeout(80);
await row('voicemail_nov18.wav').click();
check('Application provides audio playback controls', (await win.locator('audio.fv-audio[controls]').count()) === 1);

// Previous Versions: subtitle, compare, and quarantine + stage clean
await node('My Documents').click();
await page.waitForTimeout(80);
await row('Q4_Financial_Report.doc').click();
await tab('Application').click();
check('Application previews a document safely with a macro warning', /Macros and other active content are blocked/.test(await win.locator('.fv-inspect-panel').innerText()));
await tab('Previous Versions').click();
check('Previous Versions shows the VSS pre-breach subtitle', (await win.locator('.fv-versions-subtitle').innerText()) === 'Snapshot source: Volume Shadow Copy (VSS) \u2014 Pre-breach (< 21 Nov 02:10)', await win.locator('.fv-versions-subtitle').innerText());
await win.locator('.fv-shadow-actions button', { hasText: 'Compare with Current' }).click();
await page.waitForTimeout(100);
const compareText = await win.locator('.fv-compare').innerText();
check('Compare with Current flags the injected Auto_Open macro', /Auto_Open/i.test(compareText) && (await win.locator('.fv-compare-alert').count()) === 1, compareText.slice(0, 60));
check('Stage Clean Version for Restore is offered', (await win.locator('.fv-shadow-actions button', { hasText: 'Stage Clean Version for Restore' }).count()) === 1);
await win.locator('.fv-compare button', { hasText: 'Quarantine current' }).click();
await page.waitForTimeout(100);
check('quarantining stages the clean version into the Restore bin', (await countOf('Restore')) === 1);
await node('Restore').click();
check('the Restore bin lists the staged document', (await names()).includes('Q4_Financial_Report.doc'));

// --- Tagging, Annotations and the custody log ---
await node('Deleted Files').click();
await page.waitForTimeout(80);
await row('budget_2004_draft.docx').click({ button: 'right' });
await frame.locator('#menu-layer .menu-item', { hasText: 'Tag as Restore' }).click();
await page.waitForTimeout(80);
await row('employee_SSNs.xlsx').click({ button: 'right' });
await frame.locator('#menu-layer .menu-item', { hasText: 'Tag as Evidence' }).click();
await page.waitForTimeout(80);
await node('Chain of Custody').click();
await page.waitForTimeout(100);
const custodyText = await win.locator('.fv-custody').innerText();
check('custody log records the Quarantine and Evidence actions', /employee_SSNs\.xlsx/.test(custodyText) && /Evidence/.test(custodyText) && /Quarantine/.test(custodyText));
await win.locator('input[aria-label="Note for employee_SSNs.xlsx"]').fill('Deleted at 02:33, likely exfiltrated');
await node('Deleted Files').click();
await page.waitForTimeout(80);
await row('employee_SSNs.xlsx').click();
await tab('Annotations').click();
const annotations = await win.locator('.fv-inspect-panel').innerText();
check('Annotations shows the file\'s Tag and its custody note', /Evidence/.test(annotations) && /Deleted at 02:33, likely exfiltrated/.test(annotations), annotations.slice(0, 80));

// --- Generate Report ---
check('Generate Report is enabled once a custody record exists', !(await win.locator('.fv-report').isDisabled()));
const judged = await frame.evaluate(() => { const g = window.win98.game; return { tags: Object.values(g.select('tags')), custody: g.select('custody').map(r => r.action), inspected: Object.keys(g.select('inspected')).length, source: g.select('discoveries')['source:local-disk-c'] !== undefined }; });
check('the tags, the custody log, the opened tabs and the disk source are game state', judged.tags.includes('evidence') && judged.tags.includes('restore') && judged.custody.includes('Quarantine') && judged.custody.includes('Evidence') && judged.inspected > 0 && judged.source, JSON.stringify(judged));
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), win.locator('.fv-report').click()]);
const reportText = readFileSync(await download.path(), 'utf8');
check('Generate Report downloads Chain_of_Custody_Report.txt', download.suggestedFilename() === 'Chain_of_Custody_Report.txt', download.suggestedFilename());
check('the report lists the Evidence and Quarantine items, with the note', /\[EVIDENCE\] employee_SSNs\.xlsx/.test(reportText) && /\[QUARANTINE\] Q4_Financial_Report\.doc/.test(reportText) && /note: Deleted at 02:33/.test(reportText));
check('the report names the CD-R media and omits Restore-only files', /DFIR Toolkit CD-R/.test(reportText) && !/budget_2004_draft/.test(reportText));

// --- Export Restore Bin to E:\Recovered\ ---
check('export is disabled before the backup drive is connected', await win.locator('.fv-export').isDisabled());
await frame.evaluate(() => window.win98.forensics.connectBackupDrive());
check('export is enabled after connecting E:', await until(async () => !(await win.locator('.fv-export').isDisabled())));
await win.locator('.fv-export').click();
await page.waitForTimeout(150);
const exportResult = await frame.evaluate(() => ({
  manifest: window.win98.vfs.exists('E:/Recovered/manifest.txt'),
  budget: window.win98.vfs.exists('E:/Recovered/budget_2004_draft.docx'),
  q4clean: window.win98.vfs.exists('E:/Recovered/Q4_Financial_Report.doc'),
  manifestText: window.win98.vfs.read('E:/Recovered/manifest.txt') ?? ''
}));
check('export wrote manifest.txt to E:\\Recovered\\', exportResult.manifest);
check('export wrote the Restore-tagged files', exportResult.budget && exportResult.q4clean, JSON.stringify({ budget: exportResult.budget, q4: exportResult.q4clean }));
check('manifest lists md5 and sha1', /md5\s+[0-9a-f]{32}/.test(exportResult.manifestText) && /sha1\s+[0-9a-f]{40}/.test(exportResult.manifestText));
check('manifest notes the clean Previous Version source for the macro doc', /Previous Version \(Volume Shadow Copy, clean/.test(exportResult.manifestText));

// --- Lifecycle ---
await closeApp();
check('closing removes the window', (await win.count()) === 0);
await frame.evaluate(() => window.win98.open('forensics'));
check('reopening shows the case as the game kept it: the disk loaded, the tags and the custody log back', (await until(async () => (await win.count()) === 1)) && (await win.locator('.fv-tree-item').count()) > 0 && (await countOf('Evidence')) >= 1);
check('and the disk cannot be added twice', await win.locator('.fv-add-source').isDisabled());
await closeApp();
check('closing the window removes it', (await win.count()) === 0);
check('no runtime errors across the whole run', errors.length === 0, JSON.stringify(errors));

const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
