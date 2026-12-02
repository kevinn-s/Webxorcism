import { describe, expect, it } from 'vitest';
import { POPUPS, SYSTEM_ONLY_COUNT, malwareChance, popupFor, popupSpot } from '../../src/game/stage1/popups';
import { DEFAULT_HAUNTING_CONFIG as CFG, reducedMotionConfig } from '../../src/game/stage1/haunting';
import { showPopup } from '../../src/bridge/popup';

describe('the pop-up list', () => {
  it('has unique ids, both kinds in quantity, and only the two icons', () => {
    expect(new Set(POPUPS.map((p) => p.id)).size).toBe(POPUPS.length);
    expect(POPUPS.filter((p) => p.kind === 'system').length).toBeGreaterThanOrEqual(10);
    expect(POPUPS.filter((p) => p.kind === 'malware').length).toBeGreaterThanOrEqual(6);
    for (const p of POPUPS) {
      expect(['error', 'warning'], p.id).toContain(p.icon);
      expect(p.title.length, p.id).toBeGreaterThan(0);
      expect(p.text.length, p.id).toBeGreaterThan(0);
      expect(`${p.title}${p.text}`, p.id).not.toMatch(/<[a-z/]/i); // text is shown with textContent; no markup
    }
  });

  it('system pop-ups name real Windows failures (a DLL, a protection fault, a file that is gone)', () => {
    const text = POPUPS.filter((p) => p.kind === 'system').map((p) => p.text).join('\n');
    expect(text).toMatch(/\.DLL/);
    expect(text).toMatch(/Protection Error|illegal operation|invalid page fault/);
    expect(text).toMatch(/missing|not found|cannot find/i);
  });
});

describe('popupFor', () => {
  it('is deterministic for a number and a seed, and differs between seeds', () => {
    const a = Array.from({ length: 40 }, (_, n) => popupFor(n).id);
    expect(Array.from({ length: 40 }, (_, n) => popupFor(n).id)).toEqual(a);
    expect(Array.from({ length: 40 }, (_, n) => popupFor(n, 2).id)).not.toEqual(a);
  });

  it('opens with system errors only, then the malware starts to speak, and speaks more as it goes', () => {
    for (let n = 0; n < SYSTEM_ONLY_COUNT; n++) expect(popupFor(n).kind).toBe('system');
    const kinds = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => popupFor(from + i).kind).filter((k) => k === 'malware').length;
    expect(kinds(SYSTEM_ONLY_COUNT, 60)).toBeGreaterThan(0);
    expect(kinds(60, 400)).toBeGreaterThan(kinds(4, 44) * 2); // far more over a longer, later stretch
    expect(malwareChance(0)).toBe(0);
    expect(malwareChance(10_000)).toBeLessThanOrEqual(0.7);
  });

  it('every entry of the list can come up', () => {
    const seen = new Set<string>();
    for (let n = 0; n < 4000; n++) seen.add(popupFor(n).id);
    expect(seen.size).toBe(POPUPS.length);
  });

  it('popupSpot stays inside the unit square and is seeded', () => {
    for (let n = 0; n < 200; n++) {
      const s = popupSpot(n);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(1);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThan(1);
    }
    expect(popupSpot(3)).toEqual(popupSpot(3));
  });
});

describe('reduced motion', () => {
  it('slows the flood, lowers its cap and caps the glitch, and leaves the rest alone', () => {
    const r = reducedMotionConfig(CFG);
    expect(r.popupIntervalEndMs).toBeGreaterThan(CFG.popupIntervalEndMs);
    expect(r.popupMaxOpen).toBeLessThan(CFG.popupMaxOpen);
    expect(Math.max(r.glitchClimaxEnd, r.glitchWipe, r.glitchLockout)).toBeLessThanOrEqual(0.5);
    expect(r.qtaTimeoutMs).toBe(CFG.qtaTimeoutMs);
    expect(r.climaxMs).toBe(CFG.climaxMs);
  });
});

describe('showPopup', () => {
  // A minimal stand-in for the DOM: enough of an element for the function to build and for the test to read.
  const fakeDocument = () => {
    const make = (tag: string) => {
      const el: any = { tag, children: [] as any[], className: '', textContent: '', type: '', listeners: {} as Record<string, () => void> };
      el.classList = { add: (c: string) => (el.className += ` ${c}`) };
      el.append = (...kids: any[]) => el.children.push(...kids);
      el.addEventListener = (name: string, fn: () => void) => (el.listeners[name] = fn);
      return el;
    };
    return { createElement: make };
  };

  it('creates a non-modal window with no taskbar button, shows the text as text, and reports its close once', async () => {
    (globalThis as any).document = fakeDocument();
    const created: Record<string, unknown>[] = [];
    const cleanups: (() => void)[] = [];
    const body: any = (globalThis as any).document.createElement('div');
    const win = { body, closed: false, addCleanup: (fn: () => void) => cleanups.push(fn) };
    const sys = {
      wm: {
        create: (o: Record<string, unknown>) => (created.push(o), win),
        close: async () => (cleanups.forEach((fn) => fn()), true),
        bounds: () => ({ width: 800, height: 560 }),
      },
    };
    let closed = 0;
    showPopup(sys, POPUPS[0]!, { x: 1, y: 1 }, () => (closed += 1));
    expect(created[0]).toMatchObject({ title: POPUPS[0]!.title, resizable: false, taskbar: false, x: 800 - 380, y: 560 - 150 });
    expect(created[0]!.modal).toBeUndefined();
    const row = body.children[0];
    expect(row.children[1].textContent).toBe(POPUPS[0]!.text); // textContent, not markup
    const ok = body.children[1].children[0];
    ok.listeners.click();
    await Promise.resolve();
    expect(closed).toBe(1);
    delete (globalThis as any).document;
  });
});
