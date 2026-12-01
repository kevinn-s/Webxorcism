/**
 * Service contracts for CENTAURY SENTINEL.
 *
 * The interface never reads data directly. Every view asks one of five services, so telemetry,
 * the search engine and correlation can be added later by replacing a service, with no UI changes:
 *
 *   registry.replace({ events: realEventStore, search: realSearchService })
 *
 * Open windows are told through `registry.subscribe` and refresh themselves.
 * Every service implements `status()` and `subscribe(fn)` (returns an unsubscribe function).
 *
 * @typedef {{ state: 'unconfigured' | 'ready' | 'error', message: string }} ServiceStatus
 * @typedef {{ ok: true } | { ok: false, code: string, message: string }} Outcome
 *
 * @typedef {{ preset: string, earliest?: number, latest?: number }} RangeSpec   see core/time-range.js
 * @typedef {{ earliest: number | null, latest: number }} ResolvedRange
 *
 * @typedef {{
 *   id: string, time: number, raw: string,
 *   host: string, source: string, sourcetype: string, index?: string,
 *   fields: Record<string, string | number | boolean | null>
 * }} SentinelEvent
 *
 * @typedef {{ name: string, type: 'string' | 'number' | 'boolean', distinct: number | null,
 *             coverage: number | null, top: Array<{ value: string, count: number }> }} FieldSummary
 *
 * @typedef {{ query: string, range: ResolvedRange, rangeSpec: RangeSpec, page: number, pageSize: number, signal?: AbortSignal }} SearchRequest
 * @typedef {{ ok: true, events: SentinelEvent[], total: number, fields: FieldSummary[],
 *             statistics?: { columns: string[], rows: Array<Array<string | number>> } }
 *           | { ok: false, code: string, message: string }} SearchOutcome
 *
 * @typedef {{ id: string, time: number, query: string, rangeSpec: RangeSpec,
 *             status: 'not-executed' | 'completed' | 'failed' | 'cancelled',
 *             message: string, resultCount: number | null, durationMs: number | null }} HistoryEntry
 *
 * @typedef {{ id: string, name: string, type: string, state: 'active' | 'idle' | 'error' | 'disabled',
 *             eventCount: number | null, lastEvent: number | null, detail: string }} DataSource
 * @typedef {{ id: string, label: string, description: string }} DataSourceType
 * @typedef {{ name: string, type: string, description: string }} DataSourceDraft
 *
 * @typedef {'critical' | 'high' | 'medium' | 'low' | 'info'} Severity
 * @typedef {{ id: string, time: number, severity: Severity, title: string, source: string,
 *             state: 'new' | 'acknowledged' | 'closed', description: string }} Alert
 *
 * @typedef {{ id: string, title: string, severity: Severity, start: number, end: number | null }} Incident
 * @typedef {{ id: string, time: number, kind: 'event' | 'alert' | 'note', severity: Severity | null,
 *             title: string, detail: string, source: string }} TimelineEntry
 *
 * @typedef {{
 *   status(): ServiceStatus,
 *   subscribe(fn: () => void): () => void,
 *   count(range: ResolvedRange): Promise<number | null>,
 *   histogram(range: ResolvedRange, buckets: number): Promise<Array<{ time: number, count: number }>>,
 *   topValues(field: string, range: ResolvedRange, limit: number): Promise<Array<{ value: string, count: number }>>,
 *   get(id: string): Promise<SentinelEvent | null>
 * }} EventStore
 *
 * @typedef {{
 *   status(): ServiceStatus,
 *   subscribe(fn: () => void): () => void,
 *   run(request: SearchRequest): Promise<SearchOutcome>,
 *   history(): HistoryEntry[],
 *   removeHistory(id: string): void,
 *   clearHistory(): void
 * }} SearchService
 *
 * @typedef {{
 *   status(): ServiceStatus,
 *   subscribe(fn: () => void): () => void,
 *   types(): DataSourceType[],
 *   list(): DataSource[],
 *   add(draft: DataSourceDraft): Promise<Outcome>,
 *   remove(id: string): Promise<Outcome>
 * }} DataSourceService
 *
 * @typedef {{
 *   status(): ServiceStatus,
 *   subscribe(fn: () => void): () => void,
 *   list(): Alert[],
 *   counts(): Record<Severity, number> | null,
 *   setState(id: string, state: 'acknowledged' | 'closed'): Promise<Outcome>
 * }} AlertService
 *
 * @typedef {{
 *   status(): ServiceStatus,
 *   subscribe(fn: () => void): () => void,
 *   incidents(): Incident[],
 *   entries(incidentId: string): Promise<TimelineEntry[]>
 * }} TimelineService
 *
 * @typedef {{ events: EventStore, search: SearchService, dataSources: DataSourceService,
 *             alerts: AlertService, timeline: TimelineService }} Services
 */
import { createEmitter } from '../core/lifecycle.js';

export { SEVERITIES } from '../core/severity.js';

export const SERVICE_NAMES = Object.freeze(['events', 'search', 'dataSources', 'alerts', 'timeline']);

/** Human names used in status text. */
export const SERVICE_LABELS = Object.freeze({
  events: 'Event store',
  search: 'Search engine',
  dataSources: 'Data source service',
  alerts: 'Alert service',
  timeline: 'Timeline service'
});

/** @param {string} message @param {string} [code] @returns {{ ok: false, code: string, message: string }} */
export function unavailable(message, code = 'unavailable') {
  return { ok: false, code, message };
}

/**
 * Holds the five services and lets them be replaced at runtime.
 * @param {Services} initial
 * @returns {Services & { replace(partial: Partial<Services>): void, subscribe(fn: (names: string[]) => void): () => void, readonly size: number }}
 */
export function createServiceRegistry(initial) {
  const emitter = createEmitter();
  const registry = /** @type {any} */ ({ ...initial });
  /** Follows each service's own change notifications and forwards them as one registry event. */
  const upstream = new Map();
  const follow = name => {
    upstream.get(name)?.();
    const service = registry[name];
    upstream.set(name, service?.subscribe?.(() => emitter.emit([name])) ?? (() => {}));
  };
  SERVICE_NAMES.forEach(follow);
  registry.replace = partial => {
    const changed = [];
    for (const name of SERVICE_NAMES) {
      if (partial && partial[name]) {
        registry[name] = partial[name];
        follow(name);
        changed.push(name);
      }
    }
    if (changed.length) emitter.emit(changed);
  };
  registry.subscribe = emitter.subscribe;
  Object.defineProperty(registry, 'size', { get: () => emitter.size });
  return registry;
}
