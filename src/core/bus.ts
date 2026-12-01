/**
 * EventBus (Core design Component 7, Core Req 8.1 to 8.3).
 *
 * - Delivery is synchronous, in registration order, to a snapshot of the handlers taken at emit time, so a
 *   handler added or removed during delivery does not change the current delivery.
 * - A throwing handler is reported on `bus:handler-error` and does not stop the others.
 * - Re-entrant emission deeper than MAX_EMIT_DEPTH is dropped and reported on `bus:handler-error`.
 */
export type Unsubscribe = () => void;

export const MAX_EMIT_DEPTH = 32;

export interface BusErrorEvents {
  'bus:handler-error': { event: string; error: unknown };
}

type AnyHandler<E> = <K extends keyof E>(type: K, payload: E[K]) => void;

export interface EventBus<E extends BusErrorEvents> {
  on<K extends keyof E>(type: K, handler: (payload: E[K]) => void): Unsubscribe;
  once<K extends keyof E>(type: K, handler: (payload: E[K]) => void): Unsubscribe;
  onAny(handler: AnyHandler<E>): Unsubscribe;
  emit<K extends keyof E>(type: K, payload: E[K]): void;
  listenerCount<K extends keyof E>(type?: K): number;
  clear(): void;
}

interface Entry {
  fn: (payload: unknown) => void;
}

export function createBus<E extends BusErrorEvents>(opts: { onError?: (e: unknown) => void } = {}): EventBus<E> {
  const handlers = new Map<keyof E, Entry[]>();
  let anyHandlers: { fn: AnyHandler<E> }[] = [];
  let depth = 0;
  const logError = opts.onError ?? ((e: unknown) => console.error(e));

  function report(event: string, error: unknown): void {
    if (event === 'bus:handler-error') {
      // An error handler failed. Never re-emit, or one bad error handler would loop.
      logError(error);
      return;
    }
    emit('bus:handler-error' as keyof E, { event, error } as E[keyof E]);
  }

  function emit<K extends keyof E>(type: K, payload: E[K]): void {
    if (depth >= MAX_EMIT_DEPTH) {
      // Report outside the depth budget so the report itself is delivered.
      const saved = depth;
      depth = 0;
      try {
        report(String(type), new Error(`emit depth exceeded ${MAX_EMIT_DEPTH} for ${String(type)}`));
      } finally {
        depth = saved;
      }
      return;
    }
    const snapshot = [...(handlers.get(type) ?? [])];
    const anySnapshot = [...anyHandlers];
    depth += 1;
    try {
      for (const h of snapshot) {
        try {
          h.fn(payload);
        } catch (error) {
          report(String(type), error);
        }
      }
      for (const h of anySnapshot) {
        try {
          h.fn(type, payload);
        } catch (error) {
          report(String(type), error);
        }
      }
    } finally {
      depth -= 1;
    }
  }

  function on<K extends keyof E>(type: K, handler: (payload: E[K]) => void): Unsubscribe {
    const entry: Entry = { fn: handler as (payload: unknown) => void };
    handlers.set(type, [...(handlers.get(type) ?? []), entry]);
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      const list = (handlers.get(type) ?? []).filter((e) => e !== entry);
      if (list.length) handlers.set(type, list);
      else handlers.delete(type);
    };
  }

  return {
    on,
    once(type, handler) {
      const off = on(type, (payload) => {
        off();
        handler(payload);
      });
      return off;
    },
    onAny(handler) {
      const entry = { fn: handler };
      anyHandlers = [...anyHandlers, entry];
      let live = true;
      return () => {
        if (!live) return;
        live = false;
        anyHandlers = anyHandlers.filter((e) => e !== entry);
      };
    },
    emit,
    listenerCount(type) {
      if (type === undefined) {
        let n = anyHandlers.length;
        for (const list of handlers.values()) n += list.length;
        return n;
      }
      return handlers.get(type)?.length ?? 0;
    },
    clear() {
      handlers.clear();
      anyHandlers = [];
    },
  };
}
