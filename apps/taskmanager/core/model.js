/**
 * Pure data logic of the Task Manager: what the lists show and what the Performance graphs plot.
 * No DOM and no host here, so tests can run it directly.
 */

/** Installed memory the Performance tab compares against (the SeraOS server has 512 MB). */
export const TOTAL_MEM_KB = 512 * 1024;
/** Samples kept per graph (one per second). */
export const HISTORY_LENGTH = 60;

export const STATUS = Object.freeze({
  running: 'Running',
  minimized: 'Minimized',
  notResponding: 'Not Responding',
});

/**
 * Rows of the Applications list. A window the game has frozen (`win.notResponding`) says so; otherwise the status
 * is Running or Minimized. Windows that are closed or have no taskbar button (dialogs) are not applications.
 * @param {ReadonlyArray<any>} windows `sys.wm.list()`
 */
export function applicationRows(windows) {
  return windows
    .filter(win => win && !win.closed && win.task)
    .map(win => ({
      id: win.id,
      title: String(win.title || win.appId || 'Untitled'),
      icon: win.icon || 'application',
      status: win.notResponding ? STATUS.notResponding : win.minimized ? STATUS.minimized : STATUS.running,
    }));
}

/**
 * Rows of the Processes list, sorted. `sort` is `{ key, desc }` with key in image, pid, user, cpu, mem.
 * @param {ReadonlyArray<{ pid: number, name: string, user: string, cpuPercent: number, memKb: number }>} processes
 * @param {{ key: 'image'|'pid'|'user'|'cpu'|'mem', desc: boolean }} [sort]
 */
export function processRows(processes, sort = { key: 'image', desc: false }) {
  const rows = processes.map(p => ({ pid: p.pid, image: p.name, user: p.user, cpu: p.cpuPercent, memKb: p.memKb }));
  const value = row => ({ image: row.image.toLowerCase(), pid: row.pid, user: row.user.toLowerCase(), cpu: row.cpu, mem: row.memKb })[sort.key];
  const dir = sort.desc ? -1 : 1;
  return rows.sort((a, b) => {
    const x = value(a);
    const y = value(b);
    const order = x < y ? -1 : x > y ? 1 : 0;
    return order * dir || a.pid - b.pid;
  });
}

/**
 * Totals for the status bar and the graphs. CPU is the sum of the processes, capped at 100.
 * @param {ReadonlyArray<{ cpuPercent: number, memKb: number }>} processes
 */
export function totals(processes) {
  const cpu = Math.min(100, Math.round(processes.reduce((n, p) => n + p.cpuPercent, 0)));
  const memKb = processes.reduce((n, p) => n + p.memKb, 0);
  const memPercent = Math.min(100, Math.round((memKb / TOTAL_MEM_KB) * 100));
  return { count: processes.length, cpu, memKb, memPercent };
}

/** Append one sample, keeping the newest `max`. Returns a new array. */
export function pushSample(history, value, max = HISTORY_LENGTH) {
  const next = [...history, Math.max(0, Math.min(100, value))];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** `12560` becomes `12,560 K`. */
export function formatKb(kb) {
  return `${Math.round(kb).toLocaleString('en-US')} K`;
}

/**
 * What End Task does to a window. A window that is Not Responding is closed without its save prompt (it cannot
 * answer one); any other window is closed the normal way, so its own prompt can run.
 * @param {{ notResponding?: boolean }} win
 */
export function endTaskMode(win) {
  return win.notResponding ? 'force' : 'close';
}
