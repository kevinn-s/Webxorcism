import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { MAX_EMIT_DEPTH, createBus, type BusErrorEvents } from '../../src/core/bus';
import { fcOpts } from '../support/fc';

interface Ev extends BusErrorEvents {
  a: number;
  b: string;
}
const quiet = { onError: () => {} };

describe('EventBus', () => {
  it('Property 23: delivers in registration order to every handler', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 30 }), fc.integer(), (n, payload) => {
        const bus = createBus<Ev>(quiet);
        const seen: [number, number][] = [];
        for (let i = 0; i < n; i++) bus.on('a', (p) => seen.push([i, p]));
        bus.emit('a', payload);
        expect(seen).toEqual(Array.from({ length: n }, (_, i) => [i, payload]));
      }),
      fcOpts,
    );
  });

  it('Property 24: an unsubscribed handler is never called and the count returns to baseline', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 20 }), (removeMask) => {
        const bus = createBus<Ev>(quiet);
        const base = bus.listenerCount('a');
        const calls: number[] = [];
        const offs = removeMask.map((_, i) => bus.on('a', () => calls.push(i)));
        removeMask.forEach((remove, i) => remove && offs[i]!());
        bus.emit('a', 1);
        expect(calls).toEqual(removeMask.flatMap((remove, i) => (remove ? [] : [i])));
        offs.forEach((off) => off());
        offs.forEach((off) => off()); // idempotent
        expect(bus.listenerCount('a')).toBe(base);
      }),
      fcOpts,
    );
  });

  it('delivers to a snapshot: handlers added or removed during delivery do not change it', () => {
    const bus = createBus<Ev>(quiet);
    const calls: string[] = [];
    let offSecond = () => {};
    bus.on('a', () => {
      calls.push('first');
      offSecond();
      bus.on('a', () => calls.push('late'));
    });
    offSecond = bus.on('a', () => calls.push('second'));
    bus.emit('a', 1);
    expect(calls).toEqual(['first', 'second']);
  });

  it('isolates a throwing handler and reports it on bus:handler-error (Core Req 8.2)', () => {
    const bus = createBus<Ev>(quiet);
    const errors: { event: string; error: unknown }[] = [];
    const calls: string[] = [];
    bus.on('bus:handler-error', (e) => errors.push(e));
    bus.on('a', () => {
      throw new Error('boom');
    });
    bus.on('a', () => calls.push('after'));
    bus.emit('a', 1);
    expect(calls).toEqual(['after']);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.event).toBe('a');
  });

  it('does not loop when a bus:handler-error handler throws', () => {
    const logged: unknown[] = [];
    const bus = createBus<Ev>({ onError: (e) => logged.push(e) });
    bus.on('bus:handler-error', () => {
      throw new Error('bad error handler');
    });
    bus.on('a', () => {
      throw new Error('boom');
    });
    bus.emit('a', 1);
    expect(logged).toHaveLength(1);
  });

  it('S11: re-entrant emission stops at depth 32 and is reported (Core Req 8.3)', () => {
    const bus = createBus<Ev>(quiet);
    const errors: string[] = [];
    let calls = 0;
    bus.on('bus:handler-error', (e) => errors.push(e.event));
    bus.on('a', (n) => {
      calls += 1;
      bus.emit('a', n + 1);
    });
    expect(() => bus.emit('a', 0)).not.toThrow();
    expect(calls).toBe(MAX_EMIT_DEPTH);
    expect(errors).toEqual(['a']);
  });

  it('once, onAny, listenerCount and clear', () => {
    const bus = createBus<Ev>(quiet);
    const got: unknown[] = [];
    bus.once('b', (s) => got.push(s));
    const offAny = bus.onAny((type, p) => got.push(`${String(type)}=${String(p)}`));
    bus.emit('b', 'x');
    bus.emit('b', 'y');
    expect(got).toEqual(['x', 'b=x', 'b=y']);
    expect(bus.listenerCount('b')).toBe(0);
    expect(bus.listenerCount()).toBe(1);
    offAny();
    bus.on('a', () => {});
    bus.clear();
    expect(bus.listenerCount()).toBe(0);
  });
});
