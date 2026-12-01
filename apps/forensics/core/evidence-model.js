/**
 * Pure evidence logic: filtering, the anomaly flags that catch tampered files, version comparison, the
 * chain-of-custody record and the export manifest. DOM-free so it can be unit-tested without a browser.
 */
import { expectedSignature, extensionOf } from './bytes.js';
import { formatIso } from './time.js';

/** 13 to 21 Nov 2003, the 9-day salvage window, as date-input values for the quick preset. */
export const SALVAGE_PRESET = { start: '2003-11-13', end: '2003-11-21' };

export const TAGS = ['restore', 'quarantine', 'evidence'];
export const TAG_LABEL = { restore: 'Restore', quarantine: 'Quarantine', evidence: 'Evidence' };

/**
 * A disguised double extension: a real content extension followed by an executable/script extension,
 * e.g. `avatar.jpg.php` or `invoice.pdf.exe`. One plain extension is not flagged.
 */
export function hasDoubleExtension(name) {
  return /\.(jpe?g|png|gif|bmp|pdf|docx?|xlsx?|txt|csv)\.(php|exe|scr|bat|cmd|js|vbs|dll|cache)$/i.test(name);
}

/**
 * Whether the file's real content signature disagrees with what its extension claims.
 * Returns { expected, actual } or null when they match or there is nothing to compare.
 */
export function signatureMismatch(file) {
  const expected = expectedSignature(file.name);
  const actual = file.magic ?? 'TEXT';
  if (!expected || expected === 'TEXT') return null; // a script with a text body is not a mismatch here
  if (expected === actual) return null;
  // .docx/.xlsx are ZIP containers; an OLE body is still a real Office doc, so do not flag that pair.
  if (expected === 'ZIP' && actual === 'OLE') return null;
  return { expected, actual };
}

/** Modified after the breach cutoff: a file that changed during or after the intrusion. */
export function isPostCutoff(file, cutoffMs) {
  return typeof file.modified === 'number' && file.modified > cutoffMs;
}

/** Every reason this file is worth a second look. Used for the row's "anomaly" marker and by tests. */
export function anomalies(file, cutoffMs) {
  const list = [];
  if (isPostCutoff(file, cutoffMs)) list.push('post-cutoff');
  if (hasDoubleExtension(file.name)) list.push('double-extension');
  if (signatureMismatch(file)) list.push('signature-mismatch');
  return list;
}

/**
 * Filter the evidence list for the file table.
 * @param {Array<any>} files
 * @param {{ node?: string, category?: string|null, search?: string, from?: number|null, to?: number|null }} q
 */
export function filterFiles(files, { node = 'all', category = null, search = '', from = null, to = null } = {}) {
  const needle = search.trim().toLowerCase();
  return files.filter(file => {
    if (node === 'deleted') {
      if (file.status !== 'deleted') return false;
    } else if (node !== 'all') {
      if (file.node !== node || file.status !== 'active') return false;
    }
    if (category && fileCategory(file.name) !== category) return false;
    if (from !== null && (file.modified === null || file.modified < from)) return false;
    if (to !== null && (file.modified === null || file.modified > to)) return false;
    if (needle && !file.name.toLowerCase().includes(needle)) return false;
    return true;
  });
}

/** The Views > File Types > By Extension categories, in tree order (Autopsy naming). */
export const CATEGORIES = ['Images', 'Videos', 'Audio', 'Archives', 'Databases', 'Documents', 'Executable'];

const CATEGORY_BY_EXTENSION = {
  Images: ['jpg', 'jpeg', 'png', 'gif', 'bmp'],
  Videos: ['avi', 'mpg', 'mpeg', 'mov', 'wmv'],
  Audio: ['wav', 'mp3', 'wma', 'ogg'],
  Archives: ['zip', 'rar', 'cab', 'gz', 'tar'],
  Databases: ['mdb', 'sql', 'db', 'sqlite'],
  Documents: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf', 'txt', 'rtf', 'csv', 'log', 'ini'],
  Executable: ['exe', 'dll', 'scr', 'bat', 'cmd', 'com', 'vbs', 'js', 'php']
};

/**
 * The By Extension category of a file name, judged by its LAST extension only (as Autopsy does), so a
 * disguised `header_bg.png` lists under Images and `avatar.jpg.php` lists under Executable. Null when unknown.
 */
export function fileCategory(name) {
  const ext = extensionOf(name);
  if (!ext) return null;
  for (const category of CATEGORIES) if (CATEGORY_BY_EXTENSION[category].includes(ext)) return category;
  return null;
}

/** Counts per tag bin from a Map<fileId, tag>. */
export function tagCounts(tags) {
  const counts = { restore: 0, quarantine: 0, evidence: 0 };
  for (const tag of tags.values()) if (tag in counts) counts[tag] += 1;
  return counts;
}

/** A chain-of-custody record. Recorded whenever a file is tagged Evidence or Quarantine. */
export function custodyRecord({ who, whenMs, action, file, note = '' }) {
  return { who, whenMs, action, fileId: file.id, fileName: file.name, filePath: `${file.dir}/${file.name}`, note };
}

/**
 * Compare a document's current text with its pre-breach shadow copy.
 * Reports line additions/removals and whether a macro/auto-exec payload appeared only in the current version.
 */
export function compareDocument(currentText, shadowText) {
  const cur = String(currentText ?? '').split('\n');
  const shadow = String(shadowText ?? '').split('\n');
  const shadowSet = new Set(shadow);
  const curSet = new Set(cur);
  const addedLines = cur.filter(line => !shadowSet.has(line));
  const removedLines = shadow.filter(line => !curSet.has(line));
  const MACRO = /(Auto_?Open|Document_Open|Shell\s*\(|powershell|cmd\.exe|base64|macro|VBA)/i;
  const macroDetected = addedLines.some(line => MACRO.test(line)) && !shadow.some(line => MACRO.test(line));
  return {
    addedLines,
    removedLines,
    macroDetected,
    identical: addedLines.length === 0 && removedLines.length === 0,
    sizeDeltaNote: `${addedLines.length} line(s) added, ${removedLines.length} removed`
  };
}

/**
 * Build the Chain of Custody summary for `Generate Report`: one entry per file recorded as Evidence or
 * Quarantine (by its latest custody action), then the full custody log (history, including notes) in the
 * order it was recorded.
 * @param {{
 *   records: Array<ReturnType<typeof custodyRecord>>,
 *   items: Array<{ tag: string, name: string, path: string, size: number, modifiedMs: number, md5: string, sha1: string }>,
 *   examiner: string, generatedMs: number
 * }} input
 */
export function buildCustodyReport({ records, items, examiner, generatedMs }) {
  const count = tag => items.filter(item => item.tag === tag).length;
  const lines = [
    'SeraOS Forensic Viewer — Chain of Custody Report',
    '================================================',
    `Generated : ${formatIso(generatedMs)}`,
    `Examiner  : ${examiner}`,
    'Media     : DFIR Toolkit CD-R (read-only)',
    'Source    : Local Disk (C:) [Read-Only]',
    '',
    'SUMMARY',
    `  Evidence items   : ${count('evidence')}`,
    `  Quarantine items : ${count('quarantine')}`,
    `  Custody records  : ${records.length}`,
    '',
    'ITEMS'
  ];
  if (!items.length) lines.push('  (none recorded as Evidence or Quarantine)');
  for (const item of items) {
    lines.push(
      `  [${item.tag.toUpperCase()}] ${item.name}`,
      `    location ${item.path}`,
      `    modified ${formatIso(item.modifiedMs)}`,
      `    size     ${item.size} bytes`,
      `    md5      ${item.md5}`,
      `    sha1     ${item.sha1}`
    );
  }
  lines.push('', 'CUSTODY LOG');
  records.forEach((rec, index) => {
    lines.push(`  ${index + 1}. ${formatIso(rec.whenMs)} | ${rec.who} | ${rec.action} | ${rec.filePath}`);
    if (rec.note) lines.push(`     note: ${rec.note}`);
  });
  lines.push('');
  return lines.join('\n');
}

/**
 * Build the `manifest.txt` for an export to `E:\Recovered\`.
 * @param {Array<{ name: string, path: string, size: number, md5: string, sha1: string, source: string, modifiedMs: number }>} items
 * @param {{ examiner: string, generatedMs: number }} meta
 */
export function buildManifest(items, { examiner, generatedMs }) {
  const lines = [
    'SeraOS Forensic Viewer — Recovery Manifest',
    '==========================================',
    `Generated : ${formatIso(generatedMs)}`,
    `Examiner  : ${examiner}`,
    `Items     : ${items.length}`,
    `Destination: E:\\Recovered\\`,
    '',
    'Each entry is a file staged for Restore, copied read-only from the evidence image.',
    ''
  ];
  for (const item of items) {
    lines.push(
      `FILE   ${item.name}`,
      `  source   ${item.source}`,
      `  path     ${item.path}`,
      `  modified ${formatIso(item.modifiedMs)}`,
      `  size     ${item.size} bytes`,
      `  md5      ${item.md5}`,
      `  sha1     ${item.sha1}`,
      ''
    );
  }
  return lines.join('\n');
}
