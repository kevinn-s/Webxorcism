/**
 * Empty service implementations. They hold no data and invent none: counts are unknown (null),
 * lists are empty, and every action reports that the matching service is not configured.
 * The only state they keep is what the user did in this session (search history).
 */
import { createEmitter } from '../core/lifecycle.js';
import { SERVICE_LABELS, unavailable } from './contracts.js';

const MAX_HISTORY = 100;

/** @param {keyof typeof SERVICE_LABELS} name @returns {import('./contracts.js').ServiceStatus} */
const notConfigured = name => ({ state: 'unconfigured', message: `${SERVICE_LABELS[name]} not configured.` });

/** @returns {import('./contracts.js').EventStore} */
export function createNullEventStore() {
  const emitter = createEmitter();
  return {
    status: () => notConfigured('events'),
    subscribe: emitter.subscribe,
    count: async () => null,
    histogram: async () => [],
    topValues: async () => [],
    get: async () => null
  };
}

/** @returns {import('./contracts.js').SearchService} */
export function createNullSearchService() {
  const emitter = createEmitter();
  /** @type {import('./contracts.js').HistoryEntry[]} */
  let history = [];
  let sequence = 0;
  return {
    status: () => notConfigured('search'),
    subscribe: emitter.subscribe,
    async run({ query, rangeSpec }) {
      const result = unavailable('Search engine not configured. The search was recorded in Search History but not executed.', 'engine-unavailable');
      sequence += 1;
      history = [
        {
          id: `session-${sequence}`,
          time: Date.now(),
          query,
          rangeSpec,
          status: 'not-executed',
          message: 'Search engine not configured.',
          resultCount: null,
          durationMs: null
        },
        ...history
      ].slice(0, MAX_HISTORY);
      emitter.emit();
      return result;
    },
    history: () => history,
    removeHistory(id) {
      history = history.filter(entry => entry.id !== id);
      emitter.emit();
    },
    clearHistory() {
      history = [];
      emitter.emit();
    }
  };
}

/** @returns {import('./contracts.js').DataSourceService} */
export function createNullDataSourceService() {
  const emitter = createEmitter();
  return {
    status: () => notConfigured('dataSources'),
    subscribe: emitter.subscribe,
    types: () => [],
    list: () => [],
    add: async () => unavailable('Data source service not configured. No connector types are available yet.'),
    remove: async () => unavailable('Data source service not configured.')
  };
}

/** @returns {import('./contracts.js').AlertService} */
export function createNullAlertService() {
  const emitter = createEmitter();
  return {
    status: () => notConfigured('alerts'),
    subscribe: emitter.subscribe,
    list: () => [],
    counts: () => null,
    setState: async () => unavailable('Alert service not configured.')
  };
}

/** @returns {import('./contracts.js').TimelineService} */
export function createNullTimelineService() {
  const emitter = createEmitter();
  return {
    status: () => notConfigured('timeline'),
    subscribe: emitter.subscribe,
    incidents: () => [],
    entries: async () => []
  };
}

/** @returns {import('./contracts.js').Services} */
export function createNullServices() {
  return {
    events: createNullEventStore(),
    search: createNullSearchService(),
    dataSources: createNullDataSourceService(),
    alerts: createNullAlertService(),
    timeline: createNullTimelineService()
  };
}
