import { describe, expect, it } from 'vitest';
import { createStore } from '../../src/core/store';

describe('Store', () => {
  it('notifies only when the recipe returns a new reference', () => {
    const store = createStore({ n: 0 });
    const seen: number[] = [];
    store.subscribe((next, prev) => seen.push(next.n - prev.n));
    store.update((s) => s);
    store.update((s) => ({ n: s.n + 2 }));
    expect(seen).toEqual([2]);
    expect(store.getState().n).toBe(2);
  });

  it('select fires only when the slice changes', () => {
    const store = createStore({ a: { v: 1 }, b: 0 });
    const seen: [number, number][] = [];
    store.select(
      (s) => s.a,
      (next, prev) => seen.push([prev.v, next.v]),
    );
    store.update((s) => ({ ...s, b: 1 }));
    store.update((s) => ({ ...s, a: { v: 2 } }));
    expect(seen).toEqual([[1, 2]]);
  });

  it('deep-freezes state when asked, so mutation throws', () => {
    const store = createStore({ list: [{ x: 1 }] }, { freeze: true });
    expect(() => {
      (store.getState().list[0] as { x: number }).x = 2;
    }).toThrow();
    store.update(() => ({ list: [{ x: 3 }] }));
    expect(Object.isFrozen(store.getState().list[0])).toBe(true);
  });

  it('a throwing listener does not stop the others; unsubscribe works', () => {
    const errors: unknown[] = [];
    const store = createStore(0, { onError: (e) => errors.push(e) });
    const seen: number[] = [];
    store.subscribe(() => {
      throw new Error('x');
    });
    const off = store.subscribe((n) => seen.push(n));
    store.update(() => 1);
    off();
    off();
    store.update(() => 2);
    expect(seen).toEqual([1]);
    expect(errors).toHaveLength(2);
  });
});
