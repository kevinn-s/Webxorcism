import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { Scope, createEmitter } from '../../apps/centaury-sentinel/core/lifecycle.js';
import { DEFAULT_OPTIONS, PAGE_SIZES, createOptionsStore, createValueStore, normalizeOptions } from '../../apps/centaury-sentinel/core/options.js';
import { SERVICE_NAMES, createServiceRegistry } from '../../apps/centaury-sentinel/services/contracts.js';
import { createNullServices } from '../../apps/centaury-sentinel/services/null-services.js';

describe('Scope', () => {
  it('runs cleanups once, last registered first, and ignores a second dispose', () => {
    const order: number[] = [];
    const scope = new Scope();
    scope.add(() => order.push(1));
    scope.add(() => order.push(2));
    scope.add(() => order.push(3));
    scope.dispose();
    scope.dispose();
    expect(order).toEqual([3, 2, 1]);
    expect(scope.disposed).toBe(true);
  });

  it('runs a cleanup immediately when added after disposal, so late async work cannot leak', () => {
    const scope = new Scope();
    scope.dispose();
    const fn = vi.fn();
    scope.add(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a failing cleanup does not stop the others', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const scope = new Scope();
    const ran = vi.fn();
    scope.add(ran);
    scope.add(() => {
      throw new Error('boom');
    });
    scope.dispose();
    expect(ran).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it('on() removes its listener on dispose, and does nothing after disposal', () => {
    const target = new EventTarget();
    const handler = vi.fn();
    const scope = new Scope();
    scope.on(target, 'ping', handler);
    target.dispatchEvent(new Event('ping'));
    scope.dispose();
    target.dispatchEvent(new Event('ping'));
    expect(handler).toHaveBeenCalledOnce();
    scope.on(target, 'ping', handler);
    target.dispatchEvent(new Event('ping'));
    expect(handler).toHaveBeenCalledOnce();
  });

  it('children are disposed with their parent and unregister themselves when disposed first', () => {
    const parent = new Scope();
    const child = parent.child();
    const cleanup = vi.fn();
    child.add(cleanup);
    expect(parent.size).toBe(1);
    child.dispose();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(parent.size).toBe(0);
    const second = parent.child();
    const cleanup2 = vi.fn();
    second.add(cleanup2);
    parent.dispose();
    expect(cleanup2).toHaveBeenCalledOnce();
    expect(second.disposed).toBe(true);
  });

  it('property: any mix of adds and unregisters runs each remaining cleanup exactly once', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 30 }), (cancelFlags) => {
        const scope = new Scope();
        const counts = cancelFlags.map(() => 0);
        const cancels = cancelFlags.map((_, i) => scope.add(() => counts[i]!++));
        cancelFlags.forEach((cancel, i) => cancel && cancels[i]!());
        scope.dispose();
        expect(counts).toEqual(cancelFlags.map(() => 1));
      }),
    );
  });
});

describe('emitter', () => {
  it('delivers to subscribers, stops after unsubscribe, and survives a throwing listener', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const emitter = createEmitter();
    const a = vi.fn();
    const off = emitter.subscribe(a);
    emitter.subscribe(() => {
      throw new Error('x');
    });
    emitter.emit(1);
    off();
    emitter.emit(2);
    expect(a).toHaveBeenCalledTimes(1);
    expect(emitter.size).toBe(1);
    spy.mockRestore();
  });
});

describe('options', () => {
  it('normalizeOptions always yields a complete, valid set, whatever it is given', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const o = normalizeOptions(raw);
        expect(['normal', 'compact']).toContain(o.density);
        expect(['local', 'utc']).toContain(o.timezone);
        expect(PAGE_SIZES).toContain(o.pageSize);
        expect(typeof o.wrapRaw).toBe('boolean');
        expect(Object.values(o.collapsed).every((v) => typeof v === 'boolean')).toBe(true);
        expect(normalizeOptions(o)).toEqual(o);
      }),
    );
  });

  it('defaults are what an empty store returns', () => {
    expect(normalizeOptions({})).toEqual(normalizeOptions(DEFAULT_OPTIONS));
  });

  it('the store validates, persists through settings, notifies, and reports its subscriber count', () => {
    const saved = new Map<string, unknown>();
    const settings = { get: (k: string, d?: unknown) => (saved.has(k) ? saved.get(k) : d), set: (k: string, v: unknown) => (saved.set(k, v), v) };
    const store = createOptionsStore(settings);
    const seen: string[] = [];
    const off = store.subscribe((o: { density: string }) => seen.push(o.density));
    expect(store.size).toBe(1);
    store.set({ density: 'compact', pageSize: 7 });
    expect(store.get().density).toBe('compact');
    expect(store.get().pageSize).toBe(DEFAULT_OPTIONS.pageSize);
    expect(createOptionsStore(settings).get().density).toBe('compact');
    expect(seen).toEqual(['compact']);
    store.reset();
    expect(store.get().density).toBe('normal');
    off();
    expect(store.size).toBe(0);
  });

  it('a value store notifies on set', () => {
    const store = createValueStore(1);
    const fn = vi.fn();
    store.subscribe(fn);
    store.set(2);
    expect(store.get()).toBe(2);
    expect(fn).toHaveBeenCalledWith(2);
  });
});

describe('empty services never invent data', () => {
  const range = { earliest: null, latest: Date.now() };

  it('events: unknown count, no series, no event', async () => {
    const { events } = createNullServices();
    expect(events.status().state).toBe('unconfigured');
    expect(await events.count(range)).toBeNull();
    expect(await events.histogram(range, 24)).toEqual([]);
    expect(await events.topValues('source', range, 5)).toEqual([]);
    expect(await events.get('x')).toBeNull();
  });

  it('data sources, alerts and timeline are empty and refuse actions with a reason', async () => {
    const { dataSources, alerts, timeline } = createNullServices();
    expect(dataSources.list()).toEqual([]);
    expect(dataSources.types()).toEqual([]);
    const added = await dataSources.add({ name: 'a', type: 'b', description: '' });
    expect(added.ok).toBe(false);
    expect((await dataSources.remove('x')).ok).toBe(false);
    expect(alerts.list()).toEqual([]);
    expect(alerts.counts()).toBeNull();
    expect((await alerts.setState('x', 'closed')).ok).toBe(false);
    expect(timeline.incidents()).toEqual([]);
    expect(await timeline.entries('x')).toEqual([]);
    for (const service of [dataSources, alerts, timeline]) expect(service.status().message).toMatch(/not configured/);
  });

  it('search never returns results; it records what the user submitted, newest first, capped, and says it was not executed', async () => {
    const { search } = createNullServices();
    const request = (query: string) => ({ query, range, rangeSpec: { preset: '-24h' }, page: 1, pageSize: 50 });
    const first = await search.run(request('one'));
    expect(first.ok).toBe(false);
    if (!first.ok) expect(first.code).toBe('engine-unavailable');
    await search.run(request('two'));
    expect(search.history().map((h) => h.query)).toEqual(['two', 'one']);
    expect(search.history().every((h) => h.status === 'not-executed' && h.resultCount === null && h.durationMs === null)).toBe(true);
    const changed = vi.fn();
    search.subscribe(changed);
    search.removeHistory(search.history()[0]!.id);
    expect(search.history().map((h) => h.query)).toEqual(['one']);
    search.clearHistory();
    expect(search.history()).toEqual([]);
    expect(changed).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 130; i++) await search.run(request(`q${i}`));
    expect(search.history().length).toBe(100);
    expect(search.history()[0]!.query).toBe('q129');
  });
});

describe('service registry', () => {
  it('replaces services, announces which ones changed, and forwards the new service changes', async () => {
    const registry = createServiceRegistry(createNullServices());
    const seen: string[][] = [];
    const off = registry.subscribe((names: string[]) => seen.push(names));
    expect(registry.size).toBe(1);
    const nextAlerts = { ...createNullServices().alerts, ...(() => { const e = createEmitter(); return { subscribe: e.subscribe, emit: e.emit }; })() };
    registry.replace({ alerts: nextAlerts });
    expect(registry.alerts).toBe(nextAlerts);
    expect(seen).toEqual([['alerts']]);
    (nextAlerts as unknown as { emit(): void }).emit();
    expect(seen).toEqual([['alerts'], ['alerts']]);
    registry.replace({});
    expect(seen.length).toBe(2);
    off();
    expect(registry.size).toBe(0);
  });

  it('stops following a replaced service', () => {
    const registry = createServiceRegistry(createNullServices());
    const old = createEmitter();
    registry.replace({ events: { ...registry.events, subscribe: old.subscribe } });
    const seen: string[][] = [];
    registry.subscribe((n: string[]) => seen.push(n));
    old.emit();
    expect(seen).toEqual([['events']]);
    registry.replace({ events: createNullServices().events });
    expect(seen.length).toBe(2); // the replacement itself is announced
    old.emit();
    expect(seen.length).toBe(2); // the old service is no longer followed
    expect(old.size).toBe(0);
  });

  it('exposes every service name', () => {
    const registry = createServiceRegistry(createNullServices());
    for (const name of SERVICE_NAMES) expect(registry[name as keyof typeof registry]).toBeTruthy();
  });
});
