import { headBytes } from '../core/bytes.js';
import { h, setChildren } from '../core/dom.js';
import { CATEGORIES, SALVAGE_PRESET, TAGS, TAG_LABEL, buildCustodyReport, buildManifest, custodyRecord, fileCategory, filterFiles, tagCounts } from '../core/evidence-model.js';
import { formatCount } from '../core/format.js';
import { md5, sha1 } from '../core/hash.js';
import { Scope } from '../core/lifecycle.js';
import { dayBound, formatTime } from '../core/time.js';
import { EVIDENCE, NODES, SHADOW_COPIES, STORY } from '../data/evidence.js';
import { createFileTable } from '../ui/file-table.js';
import { createInspector } from '../ui/inspector.js';

export const APP_ID = 'forensics';
export const PRODUCT_NAME = 'Forensic Viewer';

/** The one data source this case can load: the server's system disk, opened read-only. */
export const DATA_SOURCE_LABEL = 'Local Disk (C:) [Read-Only]';

const EMPTY_BEFORE_LOAD = 'No data source loaded. Click Add Data Source and choose Local Disk (C:) [Read-Only].';
const EMPTY_AFTER_LOAD = 'No files match the current selection and filters.';

/** Icons (names the Win98 host understands) for the tree. */
const CATEGORY_ICON = { Images: 'paint', Videos: 'mediaplayer', Audio: 'mediaplayer', Archives: 'folder', Databases: 'file', Documents: 'notepad', Executable: 'run' };

/**
 * Build one Forensic Viewer window on the Win98 host, laid out like Autopsy: a Tree Viewer (left), a Result
 * Viewer table (top right) and a Content Viewer with tabs (bottom right), under a read-only banner and a
 * toolbar. It is the tool on the DFIR Toolkit CD-R, so it starts empty until a data source is added. It never
 * writes to the evidence image; its only writes are the Phase 3 export to the external backup drive
 * `E:\Recovered\` and the downloadable Chain of Custody report.
 *
 * @param {{ sys: any, args?: { x?: number, y?: number }, onClosed?: () => void }} config
 */
export function createForensicsWindow({ sys, args = {}, onClosed }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: 'forensics', width: 920, height: 640, minWidth: 660, minHeight: 440, x: args.x, y: args.y });
  const scope = new Scope();

  const shadowById = new Map(SHADOW_COPIES.map(s => [s.fileId, s]));
  /** @type {Map<string, string>} fileId -> tag */
  const tags = new Map();
  /** Files whose Restore export should use the clean Previous Version instead of the current bytes. */
  const stagedClean = new Set();
  /** @type {Array<ReturnType<typeof custodyRecord>>} */
  const custody = [];
  // What the player judges is game state (stage2 task 10.2): every change is sent through `sys.game`, one record per
  // action, and the window reads it back, so a closed and reopened window shows the same case.
  const game = sys.game;
  const send = action => game?.dispatch?.(action);
  const GAME_TAB = { hex: 'hex', text: 'text', application: 'app', metadata: 'meta', versions: 'prev' };
  if (game?.select) {
    const known = new Set(EVIDENCE.map(f => f.id));
    for (const [id, tag] of Object.entries(game.select('tags'))) if (known.has(id)) tags.set(id, tag);
    for (const id of Object.keys(game.select('stagedClean'))) if (known.has(id)) stagedClean.add(id);
    for (const rec of game.select('custody')) custody.push({ ...rec });
  }

  let loaded = false;
  /** Current Tree Viewer selection ({ type: 'node' | 'ext' | 'bin' | 'custody', id }); null until a source is added. */
  let selection = null;
  /** Tree nodes that are expanded, by key. */
  const expanded = new Set(['root-ds', 'ds-disk', 'root-views', 'ft', 'byext', 'root-tags', 'root-case']);
  const filters = { search: '', from: dayBound(SALVAGE_PRESET.start), to: dayBound(SALVAGE_PRESET.end, { endOfDay: true }) };
  let exported = false;
  let lastReport = null;
  /** The open Add Data Source dialog, if any. */
  let dialogWin = null;

  // ---- Status bar ----
  const statusBar = sys.statusBar(win, '');
  statusBar.classList.add('fv-statusbar');
  const statusMsg = h('span', { class: 'fv-status-cell', role: 'status', 'aria-live': 'polite', text: 'Ready' });
  const statusCount = h('span', { class: 'fv-status-cell' });
  const statusMedia = h('span', { class: 'fv-status-cell fv-status-media', text: 'Media: DFIR Toolkit CD-R (read-only)' });
  const statusDrive = h('span', { class: 'fv-status-cell fv-status-drive' });
  statusBar.replaceChildren(statusMsg, statusCount, statusMedia, statusDrive);
  const status = text => {
    statusMsg.textContent = text;
  };

  // ---- Read-only banner ----
  const banner = h('div', { class: 'fv-banner', role: 'status' }, h('span', { class: 'fv-banner-dot', 'aria-hidden': 'true' }), h('span', { text: 'READ-ONLY MODE: active content blocked' }));

  // ---- Toolbar: Add Data Source, Date Range, Search, Export Restore Bin, Generate Report ----
  const addButton = h('button', { type: 'button', class: 'win-button fv-add-source', text: 'Add Data Source' });
  const presetButton = h('button', { type: 'button', class: 'win-button fv-preset', text: 'Nov 13\u201321, 2003' });
  const startInput = h('input', { type: 'date', class: 'sunken fv-date', 'aria-label': 'Date range start', value: SALVAGE_PRESET.start, min: '2003-01-01', max: '2003-12-31' });
  const endInput = h('input', { type: 'date', class: 'sunken fv-date', 'aria-label': 'Date range end', value: SALVAGE_PRESET.end, min: '2003-01-01', max: '2003-12-31' });
  const search = h('input', { type: 'search', class: 'sunken fv-search', 'aria-label': 'Search by file name or extension', placeholder: 'File name or extension\u2026', spellcheck: false, autocomplete: 'off' });
  const exportButton = h('button', { type: 'button', class: 'win-button fv-export', text: 'Export Restore Bin', disabled: true });
  const reportButton = h('button', { type: 'button', class: 'win-button fv-report', text: 'Generate Report', disabled: true });

  const toolbar = h(
    'div',
    { class: 'fv-toolbar' },
    addButton,
    h('div', { class: 'fv-tool-group' }, h('span', { class: 'fv-tool-label', text: 'Date Range' }), presetButton, startInput, h('span', { class: 'fv-tool-sep', text: '\u2013' }), endInput),
    h('label', { class: 'fv-tool-group fv-tool-search' }, h('span', { class: 'fv-tool-label', text: 'Search' }), search),
    h('span', { class: 'fv-tool-spacer' }),
    exportButton,
    reportButton
  );

  // ---- Left pane (Tree Viewer) ----
  const treeEl = h('div', { class: 'fv-tree sunken', role: 'tree', 'aria-label': 'Tree Viewer' });

  // ---- Right side: Result Viewer table (top) + custody view share the slot ----
  const table = createFileTable({
    scope,
    cutoffMs: STORY.cutoff,
    tags,
    onSelect: file => inspector.show(file),
    onContextMenu: (file, x, y) => openTagMenu(file, x, y)
  });
  table.setEmptyMessage(EMPTY_BEFORE_LOAD);
  const custodyHost = h('div', { class: 'fv-custody', hidden: true });
  const listSlot = h('div', { class: 'fv-list-slot' }, table.el, custodyHost);

  // ---- Content Viewer ----
  const inspector = createInspector({
    scope,
    cutoffMs: STORY.cutoff,
    getShadow: id => shadowById.get(id) ?? null,
    getAnnotations: file => ({ tag: tags.get(file.id), stagedClean: stagedClean.has(file.id), records: custody.filter(rec => rec.fileId === file.id) }),
    onStageClean: (file, source) => stageClean(file, source),
    onQuarantine: file => setTag(file, 'quarantine'),
    onInspect: (file, tab) => {
      if (GAME_TAB[tab]) send({ t: 'evidence/inspect', fileId: file.id, tab: GAME_TAB[tab] });
    },
    status
  });

  const rightPane = h('div', { class: 'fv-right' }, h('div', { class: 'fv-list-pane' }, listSlot), h('div', { class: 'fv-inspect-pane' }, inspector.el));
  const body = h('div', { class: 'fv-body' }, h('div', { class: 'fv-left-pane' }, treeEl), rightPane);
  const root = h('div', { class: 'fv' }, banner, toolbar, body);
  win.body.append(root);

  // ---- Tree Viewer ----
  /** The tree as data: Data Sources, Views (File Types > By Extension, Deleted Files), Tags, Case. */
  function treeModel() {
    const counts = tagCounts(tags);
    const activeFiles = EVIDENCE.filter(f => f.status === 'active');
    return [
      {
        key: 'root-ds',
        label: 'Data Sources',
        icon: 'computer',
        children: [
          {
            key: 'ds-disk',
            type: 'node',
            id: 'all',
            label: DATA_SOURCE_LABEL,
            icon: 'drive',
            count: EVIDENCE.length,
            children: NODES.map(n => ({ key: `node-${n.id}`, type: 'node', id: n.id, label: n.label, icon: 'folder', count: activeFiles.filter(f => f.node === n.id).length }))
          }
        ]
      },
      {
        key: 'root-views',
        label: 'Views',
        icon: 'find',
        children: [
          {
            key: 'ft',
            label: 'File Types',
            icon: 'folder',
            children: [
              {
                key: 'byext',
                label: 'By Extension',
                icon: 'folder',
                children: CATEGORIES.map(c => ({ key: `ext-${c}`, type: 'ext', id: c, label: c, icon: CATEGORY_ICON[c], count: EVIDENCE.filter(f => fileCategory(f.name) === c).length }))
              }
            ]
          },
          { key: 'deleted', type: 'node', id: 'deleted', label: 'Deleted Files', icon: 'recycle', count: EVIDENCE.filter(f => f.status === 'deleted').length }
        ]
      },
      { key: 'root-tags', label: 'Tags', icon: 'folder', children: TAGS.map(tag => ({ key: `bin-${tag}`, type: 'bin', id: tag, label: TAG_LABEL[tag], icon: 'folder', count: counts[tag] })) },
      { key: 'root-case', label: 'Case', icon: 'documents', children: [{ key: 'custody', type: 'custody', id: 'custody', label: 'Chain of Custody', icon: 'notepad', count: custody.length }] }
    ];
  }

  function treeRows(node, depth) {
    const hasChildren = !!node.children;
    const open = expanded.has(node.key);
    const selectable = !!node.type;
    const active = selectable && selection?.type === node.type && selection?.id === node.id;
    const item = h(
      'button',
      {
        type: 'button',
        role: 'treeitem',
        class: `fv-tree-item${active ? ' is-active' : ''}${selectable ? '' : ' is-container'}`,
        'data-key': node.key,
        'data-type': node.type ?? '',
        'data-id': node.id ?? '',
        'aria-level': String(depth + 1),
        'aria-selected': String(active),
        'aria-expanded': hasChildren ? String(open) : null,
        style: `padding-left:${6 + depth * 14}px`
      },
      h('span', { class: 'fv-twisty', 'data-toggle': hasChildren ? '1' : null, 'aria-hidden': 'true', text: hasChildren ? (open ? '\u25BE' : '\u25B8') : '' }),
      node.icon ? h('span', { class: 'fv-tree-icon', 'aria-hidden': 'true', innerHTML: sys.icon(node.icon, 16) }) : null,
      h('span', { class: 'fv-tree-label', text: node.label }),
      node.count !== undefined ? h('span', { class: 'fv-tree-count', text: formatCount(node.count) }) : null
    );
    return [item, ...(hasChildren && open ? node.children.flatMap(child => treeRows(child, depth + 1)) : [])];
  }

  function renderTree() {
    if (!loaded) {
      setChildren(treeEl, h('p', { class: 'fv-tree-empty', text: 'No data source. Use Add Data Source to load the server disk.' }));
      return;
    }
    setChildren(treeEl, ...treeModel().flatMap(node => treeRows(node, 0)));
  }

  scope.on(treeEl, 'click', event => {
    const target = /** @type {HTMLElement} */ (event.target);
    const item = target.closest('button[data-key]');
    if (!item) return;
    // The arrow always toggles; a container (File Types, Views, ...) toggles when clicked anywhere.
    if (target.closest('[data-toggle]') || !item.dataset.type) {
      const key = item.dataset.key;
      if (expanded.has(key)) expanded.delete(key);
      else expanded.add(key);
      renderTree();
      return;
    }
    selection = { type: item.dataset.type, id: item.dataset.id };
    renderTree();
    applyView();
  });

  // ---- Result Viewer contents ----
  function visibleFiles() {
    if (!loaded || !selection) return [];
    if (selection.type === 'bin') return EVIDENCE.filter(f => tags.get(f.id) === selection.id);
    if (selection.type === 'ext') return filterFiles(EVIDENCE, { node: 'all', category: selection.id, search: filters.search, from: filters.from, to: filters.to });
    return filterFiles(EVIDENCE, { node: selection.id, search: filters.search, from: filters.from, to: filters.to });
  }

  function labelForSelection() {
    if (!selection) return '';
    if (selection.type === 'bin') return `Tags > ${TAG_LABEL[selection.id]}`;
    if (selection.type === 'ext') return `File Types > By Extension > ${selection.id}`;
    if (selection.id === 'all') return DATA_SOURCE_LABEL;
    if (selection.id === 'deleted') return 'Deleted Files';
    return NODES.find(n => n.id === selection.id)?.label ?? selection.id;
  }

  /** Enable or disable toolbar controls from the current state. */
  function syncControls() {
    const filterable = loaded && selection !== null && (selection.type === 'node' || selection.type === 'ext');
    addButton.disabled = loaded;
    addButton.title = loaded ? 'The server disk is already added.' : 'Add the server disk to this case.';
    for (const control of [startInput, endInput, presetButton, search]) control.disabled = !filterable;
    reportButton.disabled = !loaded || custody.length === 0;
    reportButton.title = custody.length === 0 ? 'Tag a file Evidence or Quarantine to record it in the Chain of Custody first.' : 'Export the Chain of Custody summary for Evidence and Quarantine items.';
  }

  function applyView() {
    syncControls();
    if (!loaded) {
      custodyHost.hidden = true;
      table.el.hidden = false;
      table.setEmptyMessage(EMPTY_BEFORE_LOAD);
      table.setRows([]);
      inspector.show(null);
      statusCount.textContent = 'No data source';
      status('Ready.');
      return;
    }
    table.setEmptyMessage(EMPTY_AFTER_LOAD);
    const isCustody = selection?.type === 'custody';
    custodyHost.hidden = !isCustody;
    table.el.hidden = isCustody;
    if (isCustody) {
      renderCustody();
      statusCount.textContent = `${formatCount(custody.length)} custody record(s)`;
      status('Chain of custody log.');
      return;
    }
    const files = visibleFiles();
    table.setRows(files);
    statusCount.textContent = `${formatCount(files.length)} file(s) \u2014 ${labelForSelection()}`;
    status('Ready.');
    // Notes edited in the custody log show up in the Annotations tab.
    inspector.refresh();
  }

  // ---- Add Data Source ----
  function loadDataSource() {
    if (loaded) return;
    loaded = true;
    send({ t: 'discover', id: 'source:local-disk-c', via: 'forensics:add-data-source' });
    selection = { type: 'node', id: 'all' };
    renderTree();
    applyView();
    updateExportButton();
    status(`Data source added: ${DATA_SOURCE_LABEL}.`);
  }

  function openAddDataSource() {
    if (loaded || dialogWin) return;
    const dlg = sys.wm.create({ title: 'Add Data Source', icon: 'forensics', width: 380, height: 250, resizable: false, modal: true, taskbar: false });
    dialogWin = dlg;
    const dlgScope = scope.child();
    let chosen = false;

    const option = h(
      'button',
      { type: 'button', role: 'option', class: 'fv-source-option', 'aria-selected': 'false', 'data-source': 'c' },
      h('span', { class: 'fv-source-icon', 'aria-hidden': 'true', innerHTML: sys.icon('drive', 32) }),
      h('span', { class: 'fv-source-text' }, h('span', { class: 'fv-source-name', text: DATA_SOURCE_LABEL }), h('span', { class: 'fv-source-sub', text: 'SERASOFT-WEB01 system disk, mounted read-only' }))
    );
    const okButton = h('button', { type: 'button', class: 'win-button fv-dialog-ok', text: 'Add', disabled: true });
    const cancelButton = h('button', { type: 'button', class: 'win-button fv-dialog-cancel', text: 'Cancel' });
    dlg.body.append(
      h(
        'div',
        { class: 'fv fv-dialog' },
        h('p', { class: 'fv-dialog-lead', text: 'Select the data source to add to this case:' }),
        h('div', { class: 'fv-source-list sunken', role: 'listbox', 'aria-label': 'Data sources' }, option),
        h('p', { class: 'fv-dialog-note', text: 'The disk is opened read-only. Nothing is written to it.' }),
        h('div', { class: 'fv-dialog-buttons' }, okButton, cancelButton)
      )
    );

    const finish = () => sys.wm.close(dlg, { force: true });
    dlg.addCleanup(() => {
      dlgScope.dispose();
      dialogWin = null;
    });
    // If this window closes while the dialog is open, close the dialog too.
    dlgScope.add(() => {
      if (!dlg.closed) sys.wm.close(dlg, { force: true });
    });
    const confirm = () => {
      if (!chosen) return;
      finish();
      loadDataSource();
    };
    dlgScope.on(option, 'click', () => {
      chosen = true;
      option.setAttribute('aria-selected', 'true');
      option.classList.add('is-selected');
      okButton.disabled = false;
    });
    dlgScope.on(option, 'dblclick', confirm);
    dlgScope.on(okButton, 'click', confirm);
    dlgScope.on(cancelButton, 'click', finish);
    dlgScope.on(dlg.el, 'keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
      }
    });
    queueMicrotask(() => option.focus());
  }

  // ---- Custody log view ----
  function renderCustody() {
    if (!custody.length) {
      setChildren(custodyHost, h('p', { class: 'fv-custody-empty', text: 'No records yet. Tagging a file Evidence or Quarantine records Who / When / Action / File here. Add a note on any record.' }));
      return;
    }
    const tableEl = h(
      'table',
      { class: 'fv-custody-table', 'aria-label': 'Chain of custody log' },
      h('thead', {}, h('tr', {}, h('th', { text: 'When (+0700)' }), h('th', { text: 'Who' }), h('th', { text: 'Action' }), h('th', { text: 'File' }), h('th', { text: 'Note' })))
    );
    const tb = h('tbody');
    custody.forEach((rec, index) => {
      const note = h('input', { type: 'text', class: 'sunken fv-custody-note', value: rec.note, 'aria-label': `Note for ${rec.fileName}`, placeholder: 'Add note\u2026', 'data-index': String(index) });
      tb.append(
        h(
          'tr',
          {},
          h('td', { text: formatTime(rec.whenMs) }),
          h('td', { text: rec.who }),
          h('td', {}, h('span', { class: `fv-badge fv-badge-${rec.action.toLowerCase()}`, text: rec.action[0] }), ` ${rec.action}`),
          h('td', { class: 'fv-custody-file', text: rec.filePath }),
          h('td', {}, note)
        )
      );
    });
    tableEl.append(tb);
    setChildren(custodyHost, h('div', { class: 'fv-custody-scroll sunken' }, tableEl));
  }

  scope.on(custodyHost, 'input', event => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input.dataset.index === undefined) return;
    const rec = custody[Number(input.dataset.index)];
    if (rec) {
      rec.note = input.value;
      send({ t: 'custody/note', index: Number(input.dataset.index), note: input.value });
    }
  });

  // ---- Tagging ----
  function setTag(file, tag) {
    const previous = tags.get(file.id);
    if (previous === tag) {
      tags.delete(file.id);
      if (tag === 'restore') stagedClean.delete(file.id);
    } else {
      tags.set(file.id, tag);
      // Evidence and Quarantine are custody-tracked actions.
      if (tag === 'evidence' || tag === 'quarantine') custody.push(custodyRecord({ who: STORY.examiner, whenMs: Date.now(), action: TAG_LABEL[tag], file }));
    }
    const judged = tags.get(file.id);
    if (judged) send({ t: 'evidence/tag', fileId: file.id, tag: judged, fileName: file.name, filePath: `${file.dir}/${file.name}` });
    else send({ t: 'evidence/untag', fileId: file.id });
    table.refreshTags();
    renderTree();
    syncControls();
    if (selection?.type === 'bin' || selection?.type === 'custody') applyView();
    inspector.refresh();
    updateExportButton();
    const now = tags.get(file.id);
    status(now ? `${file.name} tagged ${TAG_LABEL[now]}.` : `${file.name} untagged.`);
  }

  function stageClean(file, source) {
    tags.set(file.id, 'restore');
    send({ t: 'evidence/tag', fileId: file.id, tag: 'restore', fileName: file.name, filePath: `${file.dir}/${file.name}` });
    if (source === 'shadow') {
      stagedClean.add(file.id);
      send({ t: 'evidence/stage-clean', fileId: file.id });
    }
    table.refreshTags();
    renderTree();
    if (selection?.type === 'bin') applyView();
    inspector.refresh();
    updateExportButton();
  }

  function openTagMenu(file, x, y) {
    const currentTag = tags.get(file.id);
    sys.contextMenu(
      [
        ...TAGS.map(tag => ({ label: `Tag as ${TAG_LABEL[tag]}`, checked: () => currentTag === tag, action: () => setTag(file, tag) })),
        { type: 'separator' },
        { label: 'Remove Tag', disabled: () => !currentTag, action: () => currentTag && setTag(file, currentTag) }
      ],
      x,
      y
    );
  }

  // ---- Export Restore Bin to E:\Recovered\ ----
  function backupConnected() {
    try {
      return sys.vfs?.stat?.(STORY.backupDrive + '/')?.type === 'directory';
    } catch {
      return false;
    }
  }

  function updateExportButton() {
    const connected = backupConnected();
    const restoreCount = [...tags.values()].filter(t => t === 'restore').length;
    exportButton.disabled = !loaded || !connected || restoreCount === 0;
    exportButton.title = !connected ? 'Connect the external backup drive (E:) in Phase 3 to enable export.' : restoreCount === 0 ? 'Tag files as Restore first.' : `Export ${restoreCount} file(s) to E:\\Recovered\\`;
    statusDrive.textContent = connected ? `Backup drive ${STORY.backupDrive} connected` : `Backup drive ${STORY.backupDrive} not connected`;
    statusDrive.classList.toggle('is-connected', connected);
  }

  function exportRestoreBin() {
    if (!backupConnected()) {
      sys.dialog?.({ title: PRODUCT_NAME, icon: 'warning', message: 'Connect the external backup drive (E:) before exporting.' });
      return;
    }
    const restoreFiles = EVIDENCE.filter(f => tags.get(f.id) === 'restore');
    if (!restoreFiles.length) return;
    try {
      sys.vfs.mkdir(STORY.recoveredDir, { recursive: true });
      const manifestItems = [];
      for (const file of restoreFiles) {
        const useShadow = stagedClean.has(file.id);
        const shadow = shadowById.get(file.id);
        const source = useShadow && shadow ? 'Previous Version (Volume Shadow Copy, clean, pre-breach)' : `evidence image (${file.status})`;
        const content = useShadow && shadow ? shadow.text ?? `[binary Previous Version of ${file.name}, ${shadow.size} bytes]` : file.text ?? `[binary file ${file.name}, ${file.size} bytes]`;
        const bytes = headBytes(useShadow && shadow ? { ...file, text: shadow.text } : file, 512);
        sys.vfs.write(`${STORY.recoveredDir}/${file.name}`, content, { mime: 'text/plain' });
        manifestItems.push({
          name: file.name,
          path: `${file.dir}/${file.name}`,
          size: useShadow && shadow ? shadow.size : file.size,
          md5: md5(bytes),
          sha1: sha1(bytes),
          source,
          modifiedMs: file.modified
        });
      }
      sys.vfs.write(`${STORY.recoveredDir}/manifest.txt`, buildManifest(manifestItems, { examiner: STORY.examiner, generatedMs: Date.now() }), { mime: 'text/plain' });
      exported = true;
      status(`Exported ${restoreFiles.length} file(s) to ${STORY.recoveredDir} with manifest.txt.`);
      sys.notify?.(`Restore bin exported to ${STORY.backupDrive}\\Recovered\\`);
    } catch (error) {
      sys.dialog?.({ title: PRODUCT_NAME, icon: 'error', message: `Export failed: ${error.message}` });
    }
  }

  // ---- Generate Report: the Chain of Custody summary, downloaded (nothing is written to the disk image) ----
  function generateReport() {
    if (!loaded || !custody.length) return;
    // Items come from the custody log, not the current tags: quarantining a file and then staging its clean
    // Previous Version re-tags it Restore, but it is still a Quarantine item for the report.
    const latestAction = new Map();
    for (const rec of custody) latestAction.set(rec.fileId, rec.action.toLowerCase());
    const items = [...latestAction].map(([fileId, tag]) => {
      const f = EVIDENCE.find(file => file.id === fileId);
      const bytes = headBytes(f, 512);
      return { tag, name: f.name, path: `${f.dir}/${f.name}`, size: f.size, modifiedMs: f.modified, md5: md5(bytes), sha1: sha1(bytes) };
    });
    lastReport = buildCustodyReport({ records: custody, items, examiner: STORY.examiner, generatedMs: Date.now() });
    sys.download?.(lastReport, 'Chain_of_Custody_Report.txt', 'text/plain');
    status('Chain of Custody report generated.');
    sys.notify?.('Chain of Custody report saved to your downloads.');
  }

  // ---- Toolbar events ----
  scope.on(addButton, 'click', openAddDataSource);
  scope.on(presetButton, 'click', () => {
    startInput.value = SALVAGE_PRESET.start;
    endInput.value = SALVAGE_PRESET.end;
    filters.from = dayBound(SALVAGE_PRESET.start);
    filters.to = dayBound(SALVAGE_PRESET.end, { endOfDay: true });
    applyView();
  });
  scope.on(startInput, 'change', () => {
    filters.from = dayBound(startInput.value);
    applyView();
  });
  scope.on(endInput, 'change', () => {
    filters.to = dayBound(endInput.value, { endOfDay: true });
    applyView();
  });
  scope.on(search, 'input', () => {
    filters.search = search.value;
    applyView();
  });
  scope.on(exportButton, 'click', exportRestoreBin);
  scope.on(reportButton, 'click', generateReport);

  // ---- Menu bar ----
  const select = (type, id) => {
    if (!loaded) return;
    selection = { type, id };
    renderTree();
    applyView();
  };
  sys.menuBar(win, [
    {
      label: 'File',
      items: () => [
        { label: 'Add Data Source...', disabled: () => loaded, action: openAddDataSource },
        { type: 'separator' },
        { label: 'Connect Backup Drive (E:)', disabled: () => backupConnected(), action: () => api.connectBackupDrive() },
        { label: 'Export Restore Bin...', disabled: () => exportButton.disabled, action: exportRestoreBin },
        { label: 'Generate Report...', disabled: () => reportButton.disabled, action: generateReport },
        { type: 'separator' },
        { label: 'Exit', action: () => win.close() }
      ]
    },
    {
      label: 'Tag',
      items: () => {
        const file = table.getSelected();
        return [
          ...TAGS.map(tag => ({ label: `Tag as ${TAG_LABEL[tag]}`, disabled: () => !file, checked: () => file && tags.get(file.id) === tag, action: () => file && setTag(file, tag) })),
          { type: 'separator' },
          { label: 'Remove Tag', disabled: () => !file || !tags.get(file.id), action: () => file && setTag(file, tags.get(file.id)) }
        ];
      }
    },
    {
      label: 'View',
      items: () => [
        { label: DATA_SOURCE_LABEL, disabled: () => !loaded, action: () => select('node', 'all') },
        { label: 'Deleted Files', disabled: () => !loaded, action: () => select('node', 'deleted') },
        { type: 'separator' },
        ...TAGS.map(tag => ({ label: `Tags > ${TAG_LABEL[tag]}`, disabled: () => !loaded, action: () => select('bin', tag) })),
        { type: 'separator' },
        { label: 'Chain of Custody', disabled: () => !loaded, action: () => select('custody', 'custody') },
        { label: 'Reset Date Range to Nov 13\u201321', disabled: () => presetButton.disabled, action: () => presetButton.click() }
      ]
    },
    {
      label: 'Help',
      items: () => [{ label: `About ${PRODUCT_NAME}`, action: () => sys.dialog?.({ title: PRODUCT_NAME, icon: 'info', message: `${PRODUCT_NAME}\nPortable read-only disk examiner from the DFIR Toolkit CD-R.\n\nSalvage window: 13\u201321 Nov 2003.\nBreach cutoff: ${STORY.cutoffLabel}.\nNothing is written to the evidence image.` }) }]
    }
  ]);

  // ---- Backup drive watching ----
  if (sys.vfs?.addEventListener) scope.on(sys.vfs, 'change', updateExportButton);

  // ---- API (exposed so a scene hotspot or tests can drive the case) ----
  const api = {
    get openWindows() {
      return win.closed ? 0 : 1;
    },
    /** Load the server disk without the dialog (tests, or a story trigger). */
    loadDataSource,
    openAddDataSource,
    connectBackupDrive() {
      try {
        sys.vfs.mkdir(STORY.backupDrive + '/', { recursive: true });
        sys.vfs.mkdir(STORY.recoveredDir, { recursive: true });
      } catch {}
      updateExportButton();
      status(`External backup drive ${STORY.backupDrive} connected.`);
    },
    generateReport,
    tag: setTag,
    get loaded() {
      return loaded;
    },
    get tags() {
      return tags;
    },
    get custody() {
      return custody;
    },
    get exported() {
      return exported;
    },
    get lastReport() {
      return lastReport;
    }
  };

  // First paint: the Tree Viewer is empty until a data source is added.
  renderTree();
  applyView();
  updateExportButton();
  // A case that already has the disk loaded opens with it loaded.
  if (game?.select?.('discoveries')['source:local-disk-c']) loadDataSource();

  win.addCleanup(() => {
    scope.dispose();
    onClosed?.();
  });

  return { win, scope, api };
}
