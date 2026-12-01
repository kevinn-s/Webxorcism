/**
 * Store (Core design Component 8): the single owner of a state value.
 *
 * - `update` replaces the state atomically; listeners run only when the recipe returns a new reference.
 * - `select` fires only when the selected slice changes under `equals` (default `Object.is`).
 * - With `freeze: true` (development builds) every new state is deep-frozen, so accidental mutation throws.
 * - A throwing listener does not stop the others; it is passed to `onError`.
 */
import type { Unsubscribe } from './bus';

export interface Store<S> {
  getState(): S;
  update(recipe: (prev: S) => S): void;
  subscribe(listener: (next: S, prev: S) => void): Unsubscribe;
  select<T>(selector: (s: S) => T, listener: (next: T, prev: T) => void, equals?: (a: T, b: T) => boolean): Unsubscribe;
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as object)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}

export function createStore<S>(initial: S, opts: { freeze?: boolean; onError?: (e: unknown) => void } = {}): Store<S> {
  const freeze = opts.freeze ?? false;
  const onError = opts.onError ?? ((e: unknown) => console.error(e));
  let state = freeze ? deepFreeze(initial) : initial;
  let listeners: ((next: S, prev: S) => void)[] = [];

  function subscribe(listener: (next: S, prev: S) => void): Unsubscribe {
    listeners = [...listeners, listener];
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      listeners = listeners.filter((l) => l !== listener);
    };
  }

  return {
    getState: () => state,
    update(recipe) {
      const prev = state;
      const next = recipe(prev);
      if (next === prev) return;
      state = freeze ? deepFreeze(next) : next;
      for (const l of [...listeners]) {
        try {
          l(state, prev);
        } catch (e) {
          onError(e);
        }
      }
    },
    subscribe,
    select(selector, listener, equals = Object.is) {
      let current = selector(state);
      return subscribe((next) => {
        const value = selector(next);
        if (equals(value, current)) return;
        const before = current;
        current = value;
        listener(value, before);
      });
    },
  };
}
