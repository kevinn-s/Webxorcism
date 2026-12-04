import { h, setChildren } from '../core/dom.js';
import { Scope } from '../core/lifecycle.js';
import { formatCount } from '../core/format.js';
import { CHANNELS, LEVELS, channelCounts, filterEvents } from '../core/event-model.js';
import { EVENTS, TIMELINE_SLOTS } from '../data/events.js';
import { createEventTable } from '../ui/event-table.js';
import { createEventDetail } from '../ui/event-detail.js';
import { createTimelineBoard } from '../ui/timeline-board.js';

export const APP_ID = 'event-viewer';
export const PRODUCT_NAME = 'Event Viewer';

/**
 * Build one Event Viewer window on the Win98 host, in the classic Windows 2000/XP MMC layout: a channels tree
 * on the left, a filter toolbar on top, a sortable event list and a detail view in the centre, and the
 * collapsible Incident Timeline board on the right.
 *
 * @param {{ sys: any, args?: { x?: number, y?: number, channel?: string }, onClosed?: () => void }} config
 */
export function createEventViewerWindow({ sys, args = {}, onClosed }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: 'event-viewer', width: 900, height: 600, minWidth: 660, minHeight: 440, x: args.x, y: args.y });
  const scope = new Scope();

  const events = EVENTS;
  const eventsById = new Map(events.map(e => [e.id, e]));
  const getEventsById = () => eventsById;

  let channel = CHANNELS.includes(args.channel) ? args.channel : 'Security';
  const filters = { eventId: '', level: 'All', search: '' };

  // ---- Status bar ----
  const statusBar = sys.statusBar(win, '');
  statusBar.classList.add('ev-statusbar');
  const statusMsg = h('span', { class: 'ev-status-cell', role: 'status', 'aria-live': 'polite', text: 'Ready' });
  const statusCount = h('span', { class: 'ev-status-cell' });
  const statusTimeline = h('span', { class: 'ev-status-cell ev-status-timeline' });
  statusBar.replaceChildren(statusMsg, statusCount, statusTimeline);
  const status = text => {
    statusMsg.textContent = text;
  };

  // ---- Toolbar (filters) ----
  const idInput = h('input', { type: 'number', class: 'sunken ev-id-input', 'aria-label': 'Filter by exact Event ID', placeholder: 'Event ID', min: '0', step: '1' });
  const levelSelect = h('select', { class: 'ev-level-select', 'aria-label': 'Filter by type / level' }, h('option', { value: 'All', text: 'All types' }), ...LEVELS.map(l => h('option', { value: l, text: l })));
  const search = h('input', { type: 'search', class: 'sunken ev-search', 'aria-label': 'Search source, user, description and command line', placeholder: 'Search source, user, description\u2026', spellcheck: false, autocomplete: 'off' });
  const clearButton = h('button', { type: 'button', class: 'win-button ev-clear', text: 'Clear Filters' });
  const counter = h('span', { class: 'ev-counter', 'aria-live': 'polite' });

  const toolbar = h(
    'div',
    { class: 'ev-toolbar' },
    h('label', { class: 'ev-tool-group' }, h('span', { class: 'ev-tool-label', text: 'Event ID' }), idInput),
    h('label', { class: 'ev-tool-group' }, h('span', { class: 'ev-tool-label', text: 'Type' }), levelSelect),
    h('label', { class: 'ev-tool-group ev-tool-search' }, h('span', { class: 'ev-tool-label', text: 'Search' }), search),
    clearButton,
    h('span', { class: 'ev-tool-spacer' }),
    counter
  );

  // ---- Left pane (channels tree) ----
  const treeEl = h('div', { class: 'ev-tree sunken', role: 'tree', 'aria-label': 'Log channels' });

  // ---- Center: table (top) + detail (bottom) ----
  // Late-bound board reference: table/detail only read it during render, after it is created below.
  /** @type {ReturnType<typeof createTimelineBoard> | null} */
  let board = null;

  const table = createEventTable({
    scope,
    isPinned: id => board?.isPinned(id) ?? false,
    onSelect: event => detail.show(event),
    onContextMenu: (event, x, y) => openPinMenu(event, x, y)
  });

  const detail = createEventDetail({
    scope,
    onPin: (event, x, y) => openPinMenu(event, x, y),
    pinnedSlotLabel: id => board?.slotLabelForEvent(id) ?? null
  });

  const center = h('div', { class: 'ev-center' }, h('div', { class: 'ev-list-pane' }, table.el), h('div', { class: 'ev-detail-pane' }, detail.el));

  // ---- Right pane (Incident Timeline board) ----
  board = createTimelineBoard({
    scope,
    slots: TIMELINE_SLOTS,
    getEventsById,
    getSelectedEvent: () => table.getSelected(),
    onRequestSelect: id => selectEventById(id),
    onChange: onTimelineChange
  });

  const body = h('div', { class: 'ev-body' }, h('div', { class: 'ev-left-pane' }, treeEl), center, board.el);
  const root = h('div', { class: 'ev' }, toolbar, body);
  win.body.append(root);

  // ---- Channels tree ----
  function renderTree() {
    const counts = channelCounts(events);
    setChildren(
      treeEl,
      h('div', { class: 'ev-tree-root' }, h('span', { class: 'ev-tree-icon', 'aria-hidden': 'true', innerHTML: sys.icon('event-viewer', 16) }), h('span', { text: 'Event Viewer (Local)' })),
      ...CHANNELS.map(name =>
        h(
          'button',
          { type: 'button', role: 'treeitem', class: `ev-tree-item${channel === name ? ' is-active' : ''}`, 'data-channel': name, 'aria-selected': String(channel === name) },
          h('span', { class: 'ev-tree-icon', 'aria-hidden': 'true', innerHTML: sys.icon('evlog', 16) }),
          h('span', { class: 'ev-tree-label', text: `${name} Log` }),
          h('span', { class: 'ev-tree-count', text: formatCount(counts[name]) })
        )
      )
    );
  }

  scope.on(treeEl, 'click', event => {
    const item = /** @type {HTMLElement} */ (event.target).closest('button[data-channel]');
    if (!item) return;
    channel = item.dataset.channel;
    renderTree();
    applyFilters();
  });

  // ---- Filtering ----
  function applyFilters() {
    const rows = filterEvents(events, { channel, eventId: filters.eventId, level: filters.level, search: filters.search });
    table.setRows(rows);
    const total = channelCounts(events)[channel] ?? 0;
    counter.textContent = `Showing ${formatCount(rows.length)} of ${formatCount(total)} events`;
    statusCount.textContent = `${channel} Log \u2014 ${formatCount(rows.length)} / ${formatCount(total)} shown`;
    status(`${channel} Log.`);
  }

  function hasActiveFilter() {
    return filters.eventId !== '' || filters.level !== 'All' || filters.search.trim() !== '';
  }

  function clearFilters() {
    filters.eventId = '';
    filters.level = 'All';
    filters.search = '';
    idInput.value = '';
    levelSelect.value = 'All';
    search.value = '';
    applyFilters();
    status('Filters cleared.');
  }

  /** Cross-navigate from a timeline chip to the underlying event, clearing filters so it is always visible. */
  function selectEventById(id) {
    const event = eventsById.get(id);
    if (!event) return;
    channel = event.channel;
    filters.eventId = '';
    filters.level = 'All';
    filters.search = '';
    idInput.value = '';
    levelSelect.value = 'All';
    search.value = '';
    renderTree();
    applyFilters();
    table.select(id);
    detail.show(event);
    status(`Showing Event ${event.eventId} in the ${channel} Log.`);
  }

  // ---- Pin menu ----
  function openPinMenu(event, x, y) {
    const items = board.slots.map(slot => ({
      label: slot.label,
      checked: () => board.slotLabelForEvent(event.id) === slot.label,
      action: () => {
        board.pin(slot.id, event.id);
        status(`Event ${event.eventId} pinned to "${slot.label}".`);
      }
    }));
    const pinnedSlot = board.slots.find(s => board.slotLabelForEvent(event.id) === s.label);
    sys.contextMenu(
      [
        { label: 'Pin to slot', disabled: true },
        ...items,
        { type: 'separator' },
        { label: 'Remove from Timeline', disabled: () => !pinnedSlot, action: () => pinnedSlot && board.unpin(pinnedSlot.id) }
      ],
      x,
      y
    );
  }

  // ---- Timeline change: refresh pin markers, detail status, completion hook ----
  /** Pins are game state (one record per action): the board is the view, `sys.game` keeps the judgement. */
  const game = sys.game;
  let restoring = false;
  function syncPinsToGame(state) {
    if (restoring || !game?.dispatch) return;
    const held = game.select('pins');
    for (const slot of state.slots) {
      const mine = slot.pinnedEventId;
      if (mine && held[slot.id] !== mine) game.dispatch({ t: 'timeline/pin', slotId: slot.id, recordId: mine });
      else if (!mine && held[slot.id]) game.dispatch({ t: 'timeline/unpin', slotId: slot.id });
    }
  }
  function onTimelineChange(state) {
    syncPinsToGame(state);
    table.refreshPins();
    detail.refresh();
    statusTimeline.textContent = `Timeline ${state.filled}/${state.total}${state.complete ? ' \u2713' : ''}`;
    statusTimeline.classList.toggle('is-complete', state.complete);
  }

  // ---- Toolbar events ----
  scope.on(idInput, 'input', () => {
    filters.eventId = idInput.value;
    applyFilters();
  });
  scope.on(levelSelect, 'change', () => {
    filters.level = levelSelect.value;
    applyFilters();
  });
  scope.on(search, 'input', () => {
    filters.search = search.value;
    applyFilters();
  });
  scope.on(clearButton, 'click', clearFilters);

  // ---- Menu bar ----
  sys.menuBar(win, [
    {
      label: 'Log',
      items: () =>
        CHANNELS.map(name => ({ label: `${name} Log`, checked: () => channel === name, action: () => { channel = name; renderTree(); applyFilters(); } })).concat([
          { type: 'separator' },
          { label: 'Clear Filters', disabled: () => !hasActiveFilter(), action: clearFilters },
          { label: 'Refresh', shortcut: 'F5', action: () => { applyFilters(); status('Refreshed.'); } },
          { type: 'separator' },
          { label: 'Exit', action: () => win.close() }
        ])
    },
    {
      label: 'View',
      items: () => [
        { label: 'Incident Timeline', checked: () => !board.collapsed, action: () => board.toggleCollapsed() },
        { type: 'separator' },
        { label: 'Newest First', action: () => { applyFilters(); } }
      ]
    },
    {
      label: 'Timeline',
      items: () => {
        const selected = table.getSelected();
        return [
          {
            label: 'Pin Selected Event',
            disabled: () => !selected,
            items: selected
              ? board.slots.map(slot => ({ label: slot.label, checked: () => board.slotLabelForEvent(selected.id) === slot.label, action: () => board.pin(slot.id, selected.id) }))
              : undefined,
            action: selected ? undefined : () => {}
          },
          { label: 'Expand / Collapse Board', action: () => board.toggleCollapsed() },
          { type: 'separator' },
          { label: 'Clear Timeline', disabled: () => board.getState().filled === 0, action: () => { for (const s of board.slots) board.unpin(s.id); status('Incident Timeline cleared.'); } }
        ];
      }
    },
    {
      label: 'Help',
      items: () => [{ label: `About ${PRODUCT_NAME}`, action: () => sys.dialog?.({ title: PRODUCT_NAME, icon: 'info', message: `${PRODUCT_NAME}\nClassic event log viewer with an Incident Timeline board.\n\nChannels: Application, Security, System.\nTimes shown in +0700.\n\nNote: placeholder events only; the Stage 2 logs are wired in later.` }) }]
    }
  ]);

  // ---- API (exposed for the game progression layer and tests) ----
  const api = {
    get openWindows() {
      return win.closed ? 0 : 1;
    },
    selectChannel(name) {
      if (!CHANNELS.includes(name)) return;
      channel = name;
      renderTree();
      applyFilters();
    },
    selectEventById,
    /** The Incident Timeline completion/validation hook for game progression. */
    timeline: {
      getState: () => board.getState(),
      subscribe: fn => board.subscribe(fn),
      pin: (slotId, eventId) => board.pin(slotId, eventId),
      unpin: slotId => board.unpin(slotId)
    }
  };

  // First paint. Pins made earlier (a save, an earlier window) are put back on the board first.
  if (game?.select) {
    restoring = true;
    for (const [slotId, recordId] of Object.entries(game.select('pins'))) if (eventsById.has(recordId)) board.pin(slotId, recordId);
    restoring = false;
  }
  renderTree();
  applyFilters();
  onTimelineChange(board.getState());

  win.addCleanup(() => {
    scope.dispose();
    onClosed?.();
  });

  return { win, scope, api };
}
