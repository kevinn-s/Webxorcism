import { SIGNATURE_LABEL, SIGNATURE_MIME, detectSignature, expectedSignature, extensionOf, headBytes, mimeByExtension } from '../core/bytes.js';
import { h, setChildren } from '../core/dom.js';
import { TAG_LABEL, compareDocument, fileCategory, hasDoubleExtension, isPostCutoff, signatureMismatch } from '../core/evidence-model.js';
import { formatCount, formatSize } from '../core/format.js';
import { md5, sha1 } from '../core/hash.js';
import { hexRows } from '../core/hex.js';
import { at, formatExif, formatTime } from '../core/time.js';
import { toneWavDataUrl } from '../core/wav.js';

/** Content Viewer tabs, in Autopsy order, plus the Stage 2 recovery tab last. */
export const TABS = [
  { id: 'hex', label: 'Hex' },
  { id: 'text', label: 'Text' },
  { id: 'application', label: 'Application' },
  { id: 'metadata', label: 'File Metadata' },
  { id: 'annotations', label: 'Annotations' },
  { id: 'versions', label: 'Previous Versions' }
];

/** The subtitle shown at the top of the Previous Versions tab. */
export const VERSIONS_SUBTITLE = 'Snapshot source: Volume Shadow Copy (VSS) \u2014 Pre-breach (< 21 Nov 02:10)';

const SCRIPT_EXTENSIONS = new Set(['php', 'js', 'bat', 'cmd', 'vbs']);

/**
 * Bottom-right Content Viewer with six tabs for the selected file: Hex, Text, Application, File Metadata,
 * Annotations and Previous Versions. Everything is read-only: files are only ever shown, never opened or run.
 *
 * @param {{
 *   scope: import('../core/lifecycle.js').Scope,
 *   cutoffMs: number,
 *   getShadow: (fileId: string) => any | null,
 *   getAnnotations: (file: any) => { tag: string | undefined, stagedClean: boolean, records: Array<any> },
 *   onStageClean: (file: any, source: 'shadow' | 'current') => void,
 *   onQuarantine: (file: any) => void,
 *   status: (text: string) => void
 * }} config
 */
export function createInspector({ scope, cutoffMs, getShadow, getAnnotations, onStageClean, onQuarantine, onInspect, status }) {
  let current = null;
  let activeTab = 'hex';
  /** Listeners created by the current render live in this child scope, so re-rendering never accumulates them. */
  let renderScope = null;

  const tabStrip = h('div', { class: 'fv-tabs', role: 'tablist', 'aria-label': 'Content viewer' });
  const tabButtons = new Map();
  for (const tab of TABS) {
    const btn = h('button', { type: 'button', role: 'tab', class: 'fv-tab', 'data-tab': tab.id, 'aria-selected': 'false', text: tab.label });
    tabButtons.set(tab.id, btn);
    tabStrip.append(btn);
  }
  const panel = h('div', { class: 'fv-inspect-panel', role: 'tabpanel' });
  const el = h('div', { class: 'fv-inspector' }, tabStrip, panel);

  scope.on(tabStrip, 'click', event => {
    const btn = /** @type {HTMLElement} */ (event.target).closest('button[data-tab]');
    if (btn) selectTab(btn.dataset.tab);
  });

  function selectTab(id) {
    activeTab = id;
    for (const [tabId, btn] of tabButtons) btn.setAttribute('aria-selected', String(tabId === id));
    render();
  }

  function render() {
    renderScope?.dispose();
    renderScope = scope.child();
    if (!current) {
      setChildren(panel, h('p', { class: 'fv-inspect-empty', text: 'Select a file in the result table to view its content. Everything shown here is read-only; active content is blocked.' }));
      return;
    }
    onInspect?.(current, activeTab);
    if (activeTab === 'hex') renderHex();
    else if (activeTab === 'text') renderText();
    else if (activeTab === 'application') renderApplication();
    else if (activeTab === 'metadata') renderMetadata();
    else if (activeTab === 'annotations') renderAnnotations();
    else renderVersions();
  }

  // ---- Hex ----
  function renderHex() {
    const file = current;
    const bytes = headBytes(file, 256);
    const actual = detectSignature(bytes);
    const expected = expectedSignature(file.name);
    const mismatch = signatureMismatch(file);
    const dump = h('div', { class: 'fv-hex sunken' });
    for (const row of hexRows(bytes)) {
      dump.append(
        h(
          'div',
          { class: 'fv-hex-row' },
          h('span', { class: 'fv-hex-offset', text: row.offset }),
          h('span', { class: 'fv-hex-bytes', text: row.hex }),
          h('span', { class: 'fv-hex-ascii', text: row.ascii })
        )
      );
    }
    setChildren(
      panel,
      mismatch
        ? h('p', { class: 'fv-hex-flag', text: `\u26A0 Signature mismatch: the first bytes are ${SIGNATURE_LABEL[actual]}, but the name claims ${expected ? SIGNATURE_LABEL[expected] : 'something else'}. This file is disguised.` })
        : h('p', { class: 'fv-hex-ok', text: `Signature: ${SIGNATURE_LABEL[actual]}${expected && expected === actual ? ' (matches extension)' : ''}.` }),
      dump
    );
  }

  // ---- Text ----
  function renderText() {
    const file = current;
    if (!file.text) {
      setChildren(panel, h('p', { class: 'fv-inspect-empty', text: 'No text content for this file. Use the Hex tab for the raw bytes.' }));
      return;
    }
    setChildren(
      panel,
      file.kind === 'binary' ? h('p', { class: 'fv-preview-note', text: 'Binary file: printable strings only.' }) : h('p', { class: 'fv-preview-note', text: 'Raw text, shown exactly as stored (never executed).' }),
      h('pre', { class: 'fv-preview-text sunken', text: file.text })
    );
  }

  // ---- Application ----
  function renderApplication() {
    const file = current;
    const p = file.preview ?? {};
    const ext = extensionOf(file.name);

    if (file.kind === 'image') {
      if (p.jumpscare) {
        setChildren(
          panel,
          h(
            'div',
            { class: 'fv-jumpscare', role: 'img', 'aria-label': 'Corrupted image: data overwritten' },
            h('div', { class: 'fv-jumpscare-face', 'aria-hidden': 'true', text: 'x_x' }),
            h('p', { class: 'fv-jumpscare-text', text: 'DATA OVERWRITTEN' })
          ),
          h('p', { class: 'fv-preview-note', text: `${p.caption ?? file.name}: pixel data was overwritten after ${formatTime(cutoffMs)}. A clean version may exist under Previous Versions.` })
        );
        return;
      }
      setChildren(panel, h('div', { class: `fv-image fv-image-${p.imageKind ?? 'generic'}`, role: 'img', 'aria-label': p.caption ?? file.name }), h('p', { class: 'fv-preview-note', text: p.caption ?? file.name }));
      return;
    }

    if (file.kind === 'audio') {
      const audio = h('audio', { class: 'fv-audio', controls: true, preload: 'none', src: toneWavDataUrl(p.tone ?? 440, p.durationSec ?? 2) });
      setChildren(panel, h('div', { class: 'fv-audio-wrap' }, h('p', { class: 'fv-preview-note', text: `${p.caption ?? file.name} \u2014 ${p.durationSec ?? '?'}s` }), audio));
      return;
    }

    const mismatch = signatureMismatch(file);
    if (mismatch) {
      setChildren(panel, h('p', { class: 'fv-hex-flag', text: `\u26A0 Preview blocked: the content is ${SIGNATURE_LABEL[mismatch.actual]}, not ${SIGNATURE_LABEL[mismatch.expected]}. Executable content is never run in READ-ONLY MODE. See the Hex tab.` }));
      return;
    }
    if (SCRIPT_EXTENSIONS.has(ext) || fileCategory(file.name) === 'Executable') {
      setChildren(panel, h('p', { class: 'fv-hex-flag', text: '\u26A0 Preview blocked: scripts and executables are never run in READ-ONLY MODE. See the Text tab for the raw source.' }));
      return;
    }
    if (file.text) {
      setChildren(
        panel,
        h('p', { class: 'fv-preview-note', text: 'Safe preview: shown as plain text. Macros and other active content are blocked.' }),
        h('div', { class: 'fv-page sunken' }, h('pre', { class: 'fv-page-text', text: file.text }))
      );
      return;
    }
    setChildren(panel, h('p', { class: 'fv-inspect-empty', text: 'No safe application preview for this file. Use the Hex or File Metadata tabs.' }));
  }

  // ---- File Metadata ----
  function renderMetadata() {
    const file = current;
    const bytes = headBytes(file, 512);
    const mismatch = signatureMismatch(file);
    const ext = extensionOf(file.name);
    const actual = detectSignature(bytes);
    const rows = [
      ['Name', file.name],
      ['Location', `${file.dir}/${file.name}`],
      ['Status', file.status === 'deleted' ? 'Deleted (recoverable)' : 'Active'],
      ['Size', formatSize(file.size)],
      ['Created Time', formatTime(file.created)],
      ['Modified Time', formatTime(file.modified)],
      ['Accessed Time', formatTime(file.accessed)],
      ['MD5', md5(bytes)],
      ['SHA-1', sha1(bytes)],
      ['Extension', ext ? `.${ext}` : '(none)'],
      ['File Type', fileCategory(file.name) ?? 'Unknown'],
      ['MIME (by extension)', mimeByExtension(file.name) ?? 'unknown'],
      ['MIME (by content)', SIGNATURE_MIME[actual] ?? 'unknown']
    ];
    const grid = h('div', { class: 'fv-meta-grid' });
    for (const [label, value] of rows) {
      const isPost = label === 'Modified Time' && isPostCutoff(file, cutoffMs);
      grid.append(h('div', { class: 'fv-meta-label', text: label }), h('div', { class: `fv-meta-value${isPost ? ' fv-meta-alert' : ''}`, text: value + (isPost ? '  \u26A0 after cutoff' : '') }));
    }
    const extra = [];
    if (mismatch) extra.push(h('p', { class: 'fv-meta-flag', text: `\u26A0 Content/extension mismatch: bytes are ${SIGNATURE_LABEL[mismatch.actual]}.` }));
    if (hasDoubleExtension(file.name)) extra.push(h('p', { class: 'fv-meta-flag', text: '\u26A0 Double extension: executable/script hidden behind a document extension.' }));
    if (file.exif) {
      const ex = h('div', { class: 'fv-meta-grid' });
      const taken = file.exif.takenWall ? formatExif(at(file.exif.takenWall)) : null;
      for (const [k, v] of [['Camera', file.exif.camera], ['Taken', taken], ['Dimensions', file.exif.dimensions]]) {
        if (v) ex.append(h('div', { class: 'fv-meta-label', text: k }), h('div', { class: 'fv-meta-value', text: v }));
      }
      extra.push(h('h4', { class: 'fv-meta-subhead', text: 'EXIF' }), ex);
    }
    setChildren(panel, grid, ...extra);
  }

  // ---- Annotations ----
  function renderAnnotations() {
    const file = current;
    const { tag, stagedClean, records } = getAnnotations(file);
    const head = h(
      'div',
      { class: 'fv-meta-grid' },
      h('div', { class: 'fv-meta-label', text: 'Tag' }),
      h('div', { class: 'fv-meta-value' }, tag ? h('span', { class: `fv-badge fv-badge-${tag}`, text: TAG_LABEL[tag][0] }) : null, tag ? ` ${TAG_LABEL[tag]}` : 'None'),
      stagedClean ? h('div', { class: 'fv-meta-label', text: 'Recovery' }) : null,
      stagedClean ? h('div', { class: 'fv-meta-value', text: 'Clean Previous Version staged for Restore' }) : null
    );
    if (!records.length) {
      setChildren(
        panel,
        head,
        h('h4', { class: 'fv-meta-subhead', text: 'Chain of Custody notes' }),
        h('p', { class: 'fv-inspect-empty', text: 'No custody records for this file. Tagging it Evidence or Quarantine records one; add notes in Case > Chain of Custody.' })
      );
      return;
    }
    const table = h('table', { class: 'fv-ann-table', 'aria-label': 'Custody notes for this file' }, h('thead', {}, h('tr', {}, h('th', { text: 'When (+0700)' }), h('th', { text: 'Who' }), h('th', { text: 'Action' }), h('th', { text: 'Note' }))));
    const body = h('tbody');
    for (const rec of records) {
      body.append(h('tr', {}, h('td', { text: formatTime(rec.whenMs) }), h('td', { text: rec.who }), h('td', { text: rec.action }), h('td', { class: 'fv-ann-note', text: rec.note || '\u2014' })));
    }
    table.append(body);
    setChildren(panel, head, h('h4', { class: 'fv-meta-subhead', text: 'Chain of Custody notes' }), table);
  }

  // ---- Previous Versions ----
  function renderVersions() {
    const file = current;
    const rs = renderScope;
    const subtitle = h('p', { class: 'fv-versions-subtitle', text: VERSIONS_SUBTITLE });
    const shadow = getShadow(file.id);
    if (!shadow) {
      setChildren(panel, subtitle, h('p', { class: 'fv-inspect-empty', text: 'No previous versions of this file. Snapshots only exist for files that were backed up before the breach.' }));
      return;
    }
    const resultBox = h('div', { class: 'fv-compare', hidden: true });
    const snapshot = h(
      'div',
      { class: 'fv-shadow-item sunken' },
      h('div', { class: 'fv-shadow-head' }, h('span', { class: 'fv-shadow-when', text: `Snapshot: ${formatTime(shadow.createdAt)} (+0700)` }), h('span', { class: 'fv-shadow-pre', text: 'pre-breach' })),
      h('p', { class: 'fv-shadow-note', text: shadow.note ?? '' }),
      h('p', { class: 'fv-shadow-sizes', text: `Snapshot size ${formatCount(shadow.size)} bytes \u2022 current ${formatCount(file.size)} bytes` }),
      h(
        'div',
        { class: 'fv-shadow-actions' },
        h('button', { type: 'button', class: 'win-button', 'data-act': 'compare', text: 'Compare with Current' }),
        h('button', { type: 'button', class: 'win-button', 'data-act': 'stage', text: 'Stage Clean Version for Restore' })
      ),
      resultBox
    );
    setChildren(panel, subtitle, snapshot);

    rs.on(snapshot, 'click', event => {
      const btn = /** @type {HTMLElement} */ (event.target).closest('button[data-act]');
      if (!btn) return;
      if (btn.dataset.act === 'stage') {
        onStageClean(file, 'shadow');
        status(`Clean version of ${file.name} staged for Restore.`);
      } else showCompare(resultBox, file, shadow, rs);
    });
  }

  function showCompare(box, file, shadow, rs) {
    box.hidden = false;
    if (file.kind === 'document' || file.kind === 'text') {
      const diff = compareDocument(file.text, shadow.text);
      const added = h('div', { class: 'fv-diff-added' });
      for (const line of diff.addedLines) added.append(h('div', { class: 'fv-diff-line', text: `+ ${line}` }));
      const removed = h('div', { class: 'fv-diff-removed' });
      for (const line of diff.removedLines) removed.append(h('div', { class: 'fv-diff-line', text: `- ${line}` }));
      setChildren(
        box,
        h('h4', { class: 'fv-compare-head', text: 'Comparison with clean Previous Version' }),
        h('p', { class: 'fv-compare-summary', text: diff.identical ? 'No differences.' : diff.sizeDeltaNote }),
        diff.macroDetected ? h('p', { class: 'fv-compare-alert', text: '\u26A0 An Auto_Open macro / downloader was added after the cutoff. This document is compromised.' }) : null,
        diff.addedLines.length ? h('h5', { class: 'fv-diff-head', text: 'Added in current version' }) : null,
        diff.addedLines.length ? h('div', { class: 'fv-diff sunken' }, added) : null,
        diff.removedLines.length ? h('h5', { class: 'fv-diff-head', text: 'Removed from current version' }) : null,
        diff.removedLines.length ? h('div', { class: 'fv-diff sunken' }, removed) : null,
        diff.macroDetected ? h('button', { type: 'button', class: 'win-button fv-quarantine-btn', 'data-quarantine': '1', text: 'Quarantine current & stage clean version' }) : null
      );
      const qbtn = box.querySelector('button[data-quarantine]');
      if (qbtn)
        rs.on(qbtn, 'click', () => {
          onQuarantine(file);
          onStageClean(file, 'shadow');
          status(`${file.name} quarantined; clean version staged for Restore.`);
        });
    } else {
      const delta = file.size - shadow.size;
      setChildren(
        box,
        h('h4', { class: 'fv-compare-head', text: 'Comparison with Previous Version' }),
        h('p', { class: 'fv-compare-summary', text: `Current is ${formatCount(Math.abs(delta))} bytes ${delta < 0 ? 'smaller' : 'larger'} than the pre-breach snapshot.` }),
        file.preview?.jumpscare ? h('p', { class: 'fv-compare-alert', text: '\u26A0 Current pixel data is overwritten/corrupted. The snapshot holds the intact image.' }) : null,
        h('p', { class: 'fv-compare-summary', text: 'Use "Stage Clean Version for Restore" to recover the intact snapshot.' })
      );
    }
  }

  selectTab(activeTab);

  return {
    el,
    show(file) {
      current = file;
      render();
    },
    refresh() {
      render();
    },
    selectTab,
    get activeTab() {
      return activeTab;
    }
  };
}
