import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HISTORY_LENGTH, STATUS, TOTAL_MEM_KB, applicationRows, endTaskMode, formatKb, processRows, pushSample, totals } from '../../apps/taskmanager/core/model.js';
import { fcOpts } from '../support/fc';

const proc = (pid: number, name: string, user = 'SYSTEM', cpuPercent = 0, memKb = 1000) => ({ pid, name, user, cpuPercent, memKb });
const win = (id: string, extra: Record<string, unknown> = {}) => ({ id, title: id, closed: false, task: {}, minimized: false, ...extra });

describe('applicationRows', () => {
  it('reports Running, Minimized and Not Responding, and skips dialogs and closed windows', () => {
    const rows = applicationRows([
      win('a'),
      win('b', { minimized: true }),
      win('c', { notResponding: true }),
      win('d', { task: undefined }), // a dialog has no taskbar button
      win('e', { closed: true }),
    ]);
    expect(rows.map((r) => [r.id, r.status])).toEqual([['a', STATUS.running], ['b', STATUS.minimized], ['c', STATUS.notResponding]]);
  });

  it('Not Responding wins over Minimized', () => {
    expect(applicationRows([win('x', { minimized: true, notResponding: true })])[0]!.status).toBe(STATUS.notResponding);
  });
});

describe('processRows', () => {
  const list = [proc(28, 'svchost.exe', 'SYSTEM', 1, 5000), proc(32, 'Explorer.exe', 'op', 7, 12000), proc(4, 'System', 'SYSTEM', 0, 200)];

  it('sorts by image name case-insensitively, then by pid', () => {
    expect(processRows(list).map((r) => r.image)).toEqual(['Explorer.exe', 'svchost.exe', 'System']);
  });

  it('sorts by each column, in both directions', () => {
    expect(processRows(list, { key: 'pid', desc: false }).map((r) => r.pid)).toEqual([4, 28, 32]);
    expect(processRows(list, { key: 'mem', desc: true }).map((r) => r.pid)).toEqual([32, 28, 4]);
    expect(processRows(list, { key: 'cpu', desc: true }).map((r) => r.pid)).toEqual([32, 28, 4]);
    expect(processRows(list, { key: 'user', desc: false }).map((r) => r.user)).toEqual(['op', 'SYSTEM', 'SYSTEM']);
  });

  it('does not change its input', () => {
    const copy = JSON.parse(JSON.stringify(list));
    processRows(list, { key: 'mem', desc: true });
    expect(list).toEqual(copy);
  });

  it('is a permutation of its input for any sort', () => {
    const arbProc = fc.record({ pid: fc.integer({ min: 0, max: 5000 }), name: fc.string({ maxLength: 8 }), user: fc.constantFrom('SYSTEM', 'op'), cpuPercent: fc.integer({ min: 0, max: 100 }), memKb: fc.integer({ min: 0, max: 99999 }) });
    fc.assert(
      fc.property(fc.array(arbProc, { maxLength: 20 }), fc.constantFrom('image', 'pid', 'user', 'cpu', 'mem'), fc.boolean(), (procs, key, desc) => {
        const rows = processRows(procs, { key, desc } as never);
        expect(rows.map((r) => r.pid).sort((a, b) => a - b)).toEqual(procs.map((p) => p.pid).sort((a, b) => a - b));
      }),
      fcOpts,
    );
  });
});

describe('totals and samples', () => {
  it('CPU is the sum capped at 100, memory a share of installed RAM', () => {
    expect(totals([proc(1, 'a', 'x', 30, TOTAL_MEM_KB / 4), proc(2, 'b', 'x', 20, TOTAL_MEM_KB / 4)])).toEqual({ count: 2, cpu: 50, memKb: TOTAL_MEM_KB / 2, memPercent: 50 });
    expect(totals([proc(1, 'a', 'x', 80, 0), proc(2, 'b', 'x', 80, TOTAL_MEM_KB * 2)])).toMatchObject({ cpu: 100, memPercent: 100 });
    expect(totals([])).toEqual({ count: 0, cpu: 0, memKb: 0, memPercent: 0 });
  });

  it('pushSample keeps the newest samples within 0 to 100 and does not mutate', () => {
    const start = [10];
    expect(pushSample(start, 150)).toEqual([10, 100]);
    expect(start).toEqual([10]);
    let h: number[] = [];
    for (let i = 0; i < HISTORY_LENGTH + 20; i++) h = pushSample(h, i % 101);
    expect(h).toHaveLength(HISTORY_LENGTH);
    expect(h.at(-1)).toBe((HISTORY_LENGTH + 19) % 101);
    expect(pushSample([], -5)).toEqual([0]);
  });

  it('formatKb groups thousands', () => {
    expect(formatKb(12560)).toBe('12,560 K');
    expect(formatKb(0)).toBe('0 K');
  });
});

describe('endTaskMode', () => {
  it('a window that is Not Responding is closed without its prompt; others close normally', () => {
    expect(endTaskMode({ notResponding: true })).toBe('force');
    expect(endTaskMode({})).toBe('close');
  });
});
