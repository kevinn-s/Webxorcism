/**
 * One Task Manager window. Three tabs: Applications (the desktop's windows), Processes (the game's sim, read
 * through `sys.game`) and Performance (CPU and memory history). All text goes through textContent.
 * It never reads the DOM or the window manager for processes (stage1 Req 2.2), and it ends a process only through
 * `sys.game.endProcess`, so the sim decides and a refusal comes back as its reason.
 */
import { h } from '../ui/dom.js';
import { HISTORY_LENGTH, applicationRows, endTaskMode, formatKb, processRows, pushSample, totals } from '../core/model.js';

export const APP_ID = 'taskmanager';
export const PRODUCT_NAME = 'Windows Task Manager';

const TABS = [
  ['apps', 'Applications'],
  ['procs', 'Processes'],
  ['perf', 'Performance'],
];

/**
 * @param {{ sys: any, args?: { tab?: string }, onClosed?: () => void }} config
 */
export function createTaskManagerWindow({ sys, args = {}, onClosed }) {
  const win = sys.wm.create({ title: PRODUCT_NAME, icon: 'taskmanager', width: 480, height: 440, minWidth: 380, minHeight: 320 });
  win.body.classList.add('tm-body');

  const game = () => sys.game;
  const processes = () => (game()?.select ? game().select('processes') : []);

  /** @type {{ tab: string, selectedApp: string|null, selectedPid: number|null, sort: { key: any, desc: boolean }, cpu: number[], mem: number[] }} */
  const state = {
    tab: TABS.some(([id]) => id === args.tab) ? args.tab : 'apps',
    selectedApp: null,
    selectedPid: null,
    sort: { key: 'image', desc: false },
    cpu: [],
    mem: [],
  };

  // --- DOM ---
  const root = h('div', { class: 'tm' });
  const tabBar = h('div', { class: 'tm-tabs', role: 'tablist' });
  const panels = h('div', { class: 'tm-panels' });
  const status = h('div', { class: 'tm-status', role: 'status' });
  root.append(tabBar, panels, status);
  win.body.append(root);

  const tabButtons = new Map();
  for (const [id, label] of TABS) {
    const button = h('button', { class: 'tm-tab', type: 'button', role: 'tab', text: label });
    button.addEventListener('click', () => select(id));
    tabBar.append(button);
    tabButtons.set(id, button);
  }

  const button = (label, onClick) => {
    const b = h('button', { class: 'tm-button', type: 'button', text: label });
    b.addEventListener('click', onClick);
    return b;
  };

  // Applications
  const appsBody = h('tbody');
  const endTask = button('End Task', () => void endSelectedApp());
  const switchTo = button('Switch To', () => {
    const target = sys.wm.list().find(w => w.id === state.selectedApp);
    if (target) sys.wm.focus(target);
  });
  const appsPanel = h(
    'div',
    { class: 'tm-panel', role: 'tabpanel' },
    h('div', { class: 'tm-list' }, h('table', { class: 'tm-table' }, h('thead', {}, h('tr', {}, h('th', { text: 'Task' }), h('th', { text: 'Status', class: 'tm-col-status' }))), appsBody)),
    h('div', { class: 'tm-actions' }, endTask, switchTo),
  );

  // Processes
  const procHead = h('tr');
  const COLUMNS = [
    ['image', 'Image Name', 'tm-col-image'],
    ['pid', 'PID', 'tm-col-num'],
    ['user', 'User Name', 'tm-col-user'],
    ['cpu', 'CPU', 'tm-col-num'],
    ['mem', 'Mem Usage', 'tm-col-num'],
  ];
  for (const [key, label, cls] of COLUMNS) {
    const th = h('th', { class: `${cls} tm-sortable`, text: label, tabIndex: 0 });
    th.addEventListener('click', () => {
      state.sort = { key, desc: state.sort.key === key ? !state.sort.desc : false };
      refresh();
    });
    procHead.append(th);
  }
  const procBody = h('tbody');
  const endProcess = button('End Process', () => void endSelectedProcess());
  const procPanel = h(
    'div',
    { class: 'tm-panel', role: 'tabpanel' },
    h('div', { class: 'tm-list' }, h('table', { class: 'tm-table' }, h('thead', {}, procHead), procBody)),
    h('div', { class: 'tm-actions' }, endProcess),
  );

  // Performance
  const cpuCanvas = h('canvas', { class: 'tm-graph', width: 240, height: 80, 'aria-label': 'CPU usage history' });
  const memCanvas = h('canvas', { class: 'tm-graph', width: 240, height: 80, 'aria-label': 'Memory usage history' });
  const cpuText = h('div', { class: 'tm-meter-text' });
  const memText = h('div', { class: 'tm-meter-text' });
  const perfPanel = h(
    'div',
    { class: 'tm-panel tm-perf', role: 'tabpanel' },
    h('fieldset', { class: 'tm-group' }, h('legend', { text: 'CPU Usage' }), cpuCanvas, cpuText),
    h('fieldset', { class: 'tm-group' }, h('legend', { text: 'Memory Usage' }), memCanvas, memText),
  );

  const panelFor = { apps: appsPanel, procs: procPanel, perf: perfPanel };
  panels.append(appsPanel, procPanel, perfPanel);

  // --- behaviour ---
  function select(id) {
    state.tab = id;
    refresh();
  }

  async function endSelectedApp() {
    const target = sys.wm.list().find(w => w.id === state.selectedApp);
    if (!target) return;
    // A window that is Not Responding cannot answer its save prompt, so it is closed without one.
    if (endTaskMode(target) === 'force') await sys.wm.close(target, { force: true });
    else await sys.wm.close(target);
    refresh();
  }

  async function endSelectedProcess() {
    const row = processes().find(p => p.pid === state.selectedPid);
    if (!row) return;
    const answer = await sys.dialog({
      title: 'Task Manager Warning',
      icon: 'warning',
      message: `WARNING: Terminating a process can cause undesired results including loss of data and system instability. Are you sure you want to terminate ${row.name}?`,
      buttons: [
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    });
    if (answer !== 'yes') return;
    const res = game()?.endProcess ? game().endProcess(row.pid) : { ok: false, reason: 'The process list is not available.' };
    if (!res.ok) await sys.dialog({ title: 'Task Manager Warning', icon: 'error', message: `Unable to terminate process. ${res.reason}` });
    refresh();
  }

  function selectableRow(cells, selected, onChoose) {
    const tr = h('tr', { class: selected ? 'selected' : '', tabIndex: 0 }, cells);
    tr.addEventListener('click', onChoose);
    tr.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onChoose();
      }
    });
    return tr;
  }

  function drawGraph(canvas, samples) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#006400';
    ctx.lineWidth = 1;
    for (let y = 0; y <= height; y += height / 4) {
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#00ff00';
    ctx.beginPath();
    const step = width / (HISTORY_LENGTH - 1);
    samples.forEach((value, i) => {
      const x = width - (samples.length - 1 - i) * step;
      const y = height - (value / 100) * (height - 1);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function refreshApps() {
    const rows = applicationRows(sys.wm.list());
    if (!rows.some(r => r.id === state.selectedApp)) state.selectedApp = null;
    appsBody.replaceChildren(
      ...rows.map(r =>
        selectableRow(
          [h('td', { class: 'tm-task' }, h('span', { class: 'tm-task-caption', text: r.title })), h('td', { class: r.status === 'Not Responding' ? 'tm-col-status tm-hung' : 'tm-col-status', text: r.status })],
          r.id === state.selectedApp,
          () => {
            state.selectedApp = r.id;
            refresh();
          },
        ),
      ),
    );
    endTask.disabled = switchTo.disabled = !state.selectedApp;
  }

  function refreshProcesses(list) {
    const rows = processRows(list, state.sort);
    if (!rows.some(r => r.pid === state.selectedPid)) state.selectedPid = null;
    procBody.replaceChildren(
      ...rows.map(r =>
        selectableRow(
          [h('td', { class: 'tm-col-image', text: r.image }), h('td', { class: 'tm-col-num', text: r.pid }), h('td', { class: 'tm-col-user', text: r.user }), h('td', { class: 'tm-col-num', text: String(r.cpu).padStart(2, '0') }), h('td', { class: 'tm-col-num', text: formatKb(r.memKb) })],
          r.pid === state.selectedPid,
          () => {
            state.selectedPid = r.pid;
            refresh();
          },
        ),
      ),
    );
    for (const th of procHead.children) th.removeAttribute('aria-sort');
    const at = COLUMNS.findIndex(([key]) => key === state.sort.key);
    procHead.children[at]?.setAttribute('aria-sort', state.sort.desc ? 'descending' : 'ascending');
    endProcess.disabled = !state.selectedPid;
  }

  function refresh() {
    if (win.closed) return;
    for (const [id, tab] of tabButtons) {
      tab.setAttribute('aria-selected', String(id === state.tab));
      tab.classList.toggle('active', id === state.tab);
    }
    for (const [id, panel] of Object.entries(panelFor)) panel.hidden = id !== state.tab;
    const list = processes();
    const t = totals(list);
    if (state.tab === 'apps') refreshApps();
    if (state.tab === 'procs') refreshProcesses(list);
    if (state.tab === 'perf') {
      drawGraph(cpuCanvas, state.cpu);
      drawGraph(memCanvas, state.mem);
      cpuText.textContent = `CPU Usage: ${t.cpu}%`;
      memText.textContent = `Memory Usage: ${formatKb(t.memKb)} of ${formatKb(512 * 1024)} (${t.memPercent}%)`;
    }
    status.textContent = `Processes: ${t.count}   |   CPU Usage: ${t.cpu}%   |   Mem Usage: ${t.memPercent}%`;
  }

  // One sample per second feeds the graphs; a change in the sim redraws at once.
  function sample() {
    const t = totals(processes());
    state.cpu = pushSample(state.cpu, t.cpu);
    state.mem = pushSample(state.mem, t.memPercent);
    refresh();
  }
  sample();
  const timer = setInterval(sample, 1000);
  win.addCleanup(() => clearInterval(timer));
  let off = null;
  try {
    off = game()?.subscribe?.(changed => {
      if (changed.includes('processes')) sample();
    });
  } catch {
    off = null;
  }
  win.addCleanup(() => off?.());
  win.addCleanup(() => onClosed?.());

  return { win, api: { selectTab: select } };
}
