import { createEmitter } from './lifecycle.js';
import { DEFAULT_RANGE, normalizeRange } from './time-range.js';

export const OPTIONS_KEY = 'centaury-sentinel.options';
export const PAGE_SIZES = Object.freeze([25, 50, 100]);

/** User preferences. Persisted through the host's settings store, so they survive closing the window. */
export const DEFAULT_OPTIONS = Object.freeze({
  density: 'normal',
  wrapRaw: false,
  timezone: 'local',
  pageSize: 50,
  defaultRange: DEFAULT_RANGE,
  showFieldSidebar: true,
  showInspector: true,
  showStatusBar: true,
  /** @type {Record<string, boolean>} collapsed state per panel id */
  collapsed: {}
});

/**
 * Validate stored options field by field. Anything unknown or malformed falls back to the default,
 * so a damaged settings entry can never break the window.
 * @param {any} raw
 */
export function normalizeOptions(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const collapsed = {};
  if (o.collapsed && typeof o.collapsed === 'object') {
    for (const [key, value] of Object.entries(o.collapsed)) if (typeof value === 'boolean' && /^[\w.-]{1,60}$/.test(key)) collapsed[key] = value;
  }
  return {
    density: o.density === 'compact' ? 'compact' : 'normal',
    wrapRaw: o.wrapRaw === true,
    timezone: o.timezone === 'utc' ? 'utc' : 'local',
    pageSize: PAGE_SIZES.includes(o.pageSize) ? o.pageSize : DEFAULT_OPTIONS.pageSize,
    defaultRange: normalizeRange(o.defaultRange),
    showFieldSidebar: o.showFieldSidebar !== false,
    showInspector: o.showInspector !== false,
    showStatusBar: o.showStatusBar !== false,
    collapsed
  };
}

/**
 * Options store backed by `settings.get/set` (the Win98 host settings).
 * @param {{ get(key: string, fallback?: any): any, set(key: string, value: any): any }} settings
 */
export function createOptionsStore(settings) {
  let current = normalizeOptions(settings.get(OPTIONS_KEY, {}));
  const emitter = createEmitter();
  return {
    get: () => current,
    /** Merge a partial update, validate, persist and notify. */
    set(patch) {
      current = normalizeOptions({ ...current, ...patch });
      settings.set(OPTIONS_KEY, current);
      emitter.emit(current);
      return current;
    },
    /** Reset every option to its default. */
    reset() {
      current = normalizeOptions({});
      settings.set(OPTIONS_KEY, current);
      emitter.emit(current);
      return current;
    },
    subscribe: emitter.subscribe,
    /** Number of live subscribers (lifecycle tests assert this returns to its baseline). */
    get size() {
      return emitter.size;
    }
  };
}

/** Small observable value, used for the shared time range. */
export function createValueStore(initial) {
  let value = initial;
  const emitter = createEmitter();
  return {
    get: () => value,
    set(next) {
      value = next;
      emitter.emit(value);
    },
    subscribe: emitter.subscribe,
    get size() {
      return emitter.size;
    }
  };
}
