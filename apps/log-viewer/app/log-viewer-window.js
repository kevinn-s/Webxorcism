import { h, setChildren } from '../core/dom.js';
import { describeBytes, formatCount, statusBand } from '../core/format.js';
import { Scope } from '../core/lifecycle.js';
import { ipCounts, parseLog, statusCodes } from '../core/parse.js';
import { LOG_PATH, RAW_LOG } from '../data/access-log.js';
import { createLogTable } from '../ui/log-table.js';

export const APP_ID = 'log-viewer';
export const PRODUCT_NAME = 'Log Viewer';

const STATUS_LABELS = { ok: 'OK', redirect: 'Redirect', warn: 'Client error', error: 'Server error' };

/**
 * Build one Log Viewer window on the Win98 host (`sys`): window chrome, menu bar and status bar are the host's.
 * The viewer reads a single `access.log` (text parsed by core/parse.js) and nothing else.
 *
 * Everything created here is registered on a Scope, so closing the window removes every listener.
 *
 * @param {{ sys: any, args?: { x?: number, y?: number, query?: string, flaggedOnly?: boolean }, onClosed?: () => void }} config
 */
export function createLogViewerWindow({ sys, args = {}, onClosed }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: 'logviewer', width: 800, height: 560, minWidth: 520, minHeight: 360, x: args.x, y: args.y });
  const scope = new Scope();

  // ---- Data: parse the access.log once. ----
  const entries = parseLog(RAW_LOG);
  const ips = ipCounts(entries);
  const codes = statusCodes(entries);

  /** Line numbers the responder has flagged as suspicious (step 7). */
  const flagged = new Set();
  /** The id a flag has in the game state (one flag per action, stage2 Req 3.5). */
  const rowIdOf = (line) => `line-${line}`;
  // Flags made earlier (a save, an earlier window) are shown again; later ones are recorded as they are made.
  const recorded = sys.game?.select?.('logFlags') ?? {};
  for (const row of entries) if (recorded[rowIdOf(row.line)]) flagged.add(row.line);
  const record = (line, on) => sys.game?.dispatch?.({ t: on ? 'log/flag' : 'log/unflag', rowId: rowIdOf(line) });

  // Current filter state.
  const filters = { search: '', status: 'all', ip: 'all' };

  // ---- Status bar (host element, three cells). ----
  const statusBar = sys.statusBar(win, '');
  statusBar.classList.add('logv-statusbar');
  const statusCount = h('span', { class: 'logv-status-cell', role: 'status', 'aria-live': 'polite' });
  const statusFlags = h('span', { class: 'logv-status-cell' });
  const statusFile = h('span', { class: 'logv-status-cell logv-status-file', text: LOG_PATH });
  statusBar.replaceChildren(statusCount, statusFlags, statusFile);

  // ---- Toolbar ----
  const search = h('input', { type: 'search', class: 'sunken logv-search', 'aria-label': 'Search URL, IP or user agent', placeholder: 'Search URL / Path, IP, User-Agent\u2026', spellcheck: false, autocomplete: 'off' });

  const statusSelect = h(
    'select',
    { class: 'logv-select', 'aria-label': 'Filter by status code' },
    h('option', { value: 'all', text: 'All status codes' }),
    ...codes.map(code => h('option', { value: String(code), text: `${code} ${STATUS_LABELS[statusBand(code)] ?? ''}`.trim() })),
    h('option', { value: 'flagged', text: 'Flagged only' })
  );

  const ipSelect = h(
    'select',
    { class: 'logv-select logv-ip-select', 'aria-label': 'Filter by IP address' },
    h('option', { value: 'all', text: `All IP addresses (${formatCount(entries.length)} reqs)` }),
    ...ips.map(({ ip, count }) => h('option', { value: ip, text: `${ip} (${formatCount(count)} ${count === 1 ? 'req' : 'reqs'})` }))
  );

  const clearButton = h('button', { type: 'button', class: 'win-button logv-clear', text: 'Clear Filters' });
  const counter = h('span', { class: 'logv-counter', 'aria-live': 'polite' });

  const toolbar = h(
    'div',
    { class: 'logv-toolbar' },
    h('label', { class: 'logv-field logv-field-search' }, h('span', { class: 'logv-field-label', text: 'Search' }), search),
    h('label', { class: 'logv-field' }, h('span', { class: 'logv-field-label', text: 'Status' }), statusSelect),
    h('label', { class: 'logv-field logv-field-ip' }, h('span', { class: 'logv-field-label', text: 'IP' }), ipSelect),
    clearButton,
    h('span', { class: 'logv-toolbar-spacer' }),
    counter
  );

  // ---- Table ----
  const table = createLogTable({
    scope,
    flagged,
    onSelect: row => showDetail(row),
    onToggleFlag: row => toggleFlag(row),
    onContextMenu: (row, x, y) => openRowMenu(row, x, y)
  });

  // ---- Detail pane ----
  const detailBody = h('div', { class: 'logv-detail-body' });
  const detail = h(
    'section',
    { class: 'logv-detail', 'aria-label': 'Selected entry detail' },
    h('header', { class: 'logv-detail-head' }, h('span', { text: 'Entry Detail' }), h('span', { class: 'logv-detail-hint', text: 'Read-only' })),
    detailBody
  );
  showDetail(null);

  const root = h('div', { class: 'logv' }, toolbar, h('div', { class: 'logv-main' }, table.el), detail);
  win.body.append(root);

  // ---- Filtering ----
  function matchesSearch(row, needle) {
    if (!needle) return true;
    return row.path.toLowerCase().includes(needle) || row.ip.toLowerCase().includes(needle) || row.userAgent.toLowerCase().includes(needle);
  }

  function currentRows() {
    const needle = filters.search.trim().toLowerCase();
    return entries.filter(row => {
      if (filters.ip !== 'all' && row.ip !== filters.ip) return false;
      if (filters.status === 'flagged') {
        if (!flagged.has(row.line)) return false;
      } else if (filters.status !== 'all' && row.status !== Number(filters.status)) return false;
      return matchesSearch(row, needle);
    });
  }

  function apply() {
    const rows = currentRows();
    table.setRows(rows);
    counter.textContent = `Showing ${formatCount(rows.length)} of ${formatCount(entries.length)} entries`;
    statusCount.textContent = `${formatCount(rows.length)} / ${formatCount(entries.length)} shown`;
    paintFlagCount();
  }

  function paintFlagCount() {
    statusFlags.textContent = flagged.size ? `${formatCount(flagged.size)} flagged` : 'No flags';
  }

  function hasActiveFilter() {
    return filters.search.trim() !== '' || filters.status !== 'all' || filters.ip !== 'all';
  }

  function clearFilters() {
    filters.search = '';
    filters.status = 'all';
    filters.ip = 'all';
    search.value = '';
    statusSelect.value = 'all';
    ipSelect.value = 'all';
    apply();
    search.focus();
  }

  // ---- Flagging ----
  function toggleFlag(row) {
    if (!row) return;
    if (flagged.has(row.line)) flagged.delete(row.line);
    else flagged.add(row.line);
    record(row.line, flagged.has(row.line));
    table.refreshFlags();
    // A row can drop out of the "Flagged only" view the moment it is unflagged.
    if (filters.status === 'flagged') apply();
    else paintFlagCount();
    if (table.getSelected()?.line === row.line) showDetail(row);
  }

  function openRowMenu(row, x, y) {
    if (!row) return;
    table.select(row.line);
    const isFlagged = flagged.has(row.line);
    sys.contextMenu(
      [
        { label: isFlagged ? 'Unflag' : 'Flag as Suspicious', icon: isFlagged ? undefined : 'find', action: () => toggleFlag(row) },
        { type: 'separator' },
        { label: 'Copy Raw Line', action: () => copy(row.raw) },
        { label: 'Copy URL / Path', action: () => copy(row.path) }
      ],
      x,
      y
    );
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;top:0', value: text });
      win.body.append(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {}
      area.remove();
    }
    sys.notify?.('Copied to clipboard.');
  }

  // ---- Detail pane ----
  function field(label, value, extraClass = '') {
    return h('div', { class: `logv-detail-field ${extraClass}`.trim() }, h('span', { class: 'logv-detail-label', text: label }), h('span', { class: 'logv-detail-value', text: value }));
  }

  function showDetail(row) {
    if (!row) {
      setChildren(detailBody, h('p', { class: 'logv-detail-empty', text: 'Select a row to see the full log line, the complete URL / Path, and the User-Agent.' }));
      return;
    }
    const band = statusBand(row.status);
    setChildren(
      detailBody,
      h(
        'div',
        { class: 'logv-detail-grid' },
        field('Timestamp', `${row.timestamp}`),
        field('IP Address', row.ip),
        field('Method', row.method),
        h(
          'div',
          { class: 'logv-detail-field' },
          h('span', { class: 'logv-detail-label', text: 'Status' }),
          h('span', { class: `logv-status logv-status-${band} logv-detail-value`, text: `${row.status} ${STATUS_LABELS[band] ?? ''}`.trim() })
        ),
        field('Size', describeBytes(row.bytes)),
        field('Flagged', flagged.has(row.line) ? 'Yes \u2014 suspicious' : 'No'),
        field('Line', `#${row.line}`)
      ),
      h('div', { class: 'logv-detail-block' }, h('span', { class: 'logv-detail-label', text: 'URL / Path' }), h('div', { class: 'logv-detail-path sunken', text: row.path })),
      h('div', { class: 'logv-detail-block' }, h('span', { class: 'logv-detail-label', text: 'User-Agent' }), h('div', { class: 'logv-detail-ua sunken', text: row.userAgent })),
      h('div', { class: 'logv-detail-block' }, h('span', { class: 'logv-detail-label', text: 'Raw log line' }), h('div', { class: 'logv-detail-raw sunken', text: row.raw }))
    );
  }

  // ---- Events ----
  scope.on(search, 'input', () => {
    filters.search = search.value;
    apply();
  });
  scope.on(statusSelect, 'change', () => {
    filters.status = statusSelect.value;
    apply();
  });
  scope.on(ipSelect, 'change', () => {
    filters.ip = ipSelect.value;
    apply();
  });
  scope.on(clearButton, 'click', clearFilters);

  // ---- Menu bar ----
  sys.menuBar(win, [
    {
      label: 'File',
      items: () => [
        { label: 'Export Flagged...', disabled: () => flagged.size === 0, action: exportFlagged },
        { type: 'separator' },
        { label: 'Exit', action: () => win.close() }
      ]
    },
    {
      label: 'Edit',
      items: () => [
        { label: 'Copy Raw Line', disabled: () => !table.getSelected(), action: () => table.getSelected() && copy(table.getSelected().raw) },
        { label: 'Copy URL / Path', disabled: () => !table.getSelected(), action: () => table.getSelected() && copy(table.getSelected().path) }
      ]
    },
    {
      label: 'View',
      items: () => [
        { label: 'Clear Filters', disabled: () => !hasActiveFilter(), action: clearFilters },
        { type: 'separator' },
        { label: 'Flagged Only', checked: () => filters.status === 'flagged', action: () => { statusSelect.value = 'flagged'; filters.status = 'flagged'; apply(); } },
        { label: 'Show All Entries', action: clearFilters }
      ]
    },
    {
      label: 'Flag',
      items: () => {
        const selected = table.getSelected();
        return [
          { label: selected && flagged.has(selected.line) ? 'Unflag Selected' : 'Flag Selected as Suspicious', disabled: () => !table.getSelected(), action: () => toggleFlag(table.getSelected()) },
          { type: 'separator' },
          { label: 'Clear All Flags', disabled: () => flagged.size === 0, action: clearFlags }
        ];
      }
    }
  ]);

  function exportFlagged() {
    const rows = entries.filter(row => flagged.has(row.line));
    if (!rows.length) return;
    const text = rows.map(row => row.raw).join('\n') + '\n';
    sys.download?.(text, 'flagged-suspicious.log', 'text/plain');
  }

  function clearFlags() {
    for (const line of flagged) record(line, false);
    flagged.clear();
    table.refreshFlags();
    if (filters.status === 'flagged') apply();
    else paintFlagCount();
    const selected = table.getSelected();
    if (selected) showDetail(selected);
  }

  // First paint.
  apply();

  if (args.flaggedOnly) {
    statusSelect.value = 'flagged';
    filters.status = 'flagged';
    apply();
  }
  if (args.query) {
    search.value = args.query;
    filters.search = args.query;
    apply();
  }

  win.addCleanup(() => {
    scope.dispose();
    onClosed?.();
  });

  queueMicrotask(() => search.focus());

  return {
    win,
    scope,
    get flaggedCount() {
      return flagged.size;
    },
    get visibleCount() {
      return table.rowCount;
    }
  };
}
