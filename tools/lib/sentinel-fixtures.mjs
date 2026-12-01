// TEST-ONLY. Fake services used by the browser checks to prove the interface works with real data
// when a service is replaced at runtime. Nothing here ships in the app: it is serialized into the page by Playwright.
// The function must stay self-contained (no imports, no outside variables).

/** @param {any} sys the Win98 host */
export function installFakeServices(sys) {
  const emitter = () => {
    const fns = new Set();
    return { fns, subscribe: (fn) => (fns.add(fn), () => fns.delete(fn)), emit: () => [...fns].forEach((fn) => fn()) };
  };
  const ready = { state: 'ready', message: 'Fixture service ready.' };
  const NOW = Date.UTC(2026, 10, 18, 12, 0, 0);
  const HOUR = 3600_000;

  // Deterministic events: 137 across 24 hours.
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const sources = ['auth.log', 'web.log', 'fw.log'];
  const events = Array.from({ length: 137 }, (_, i) => {
    const source = sources[i % 3];
    const user = ['root', 'svc-backup', 'jdoe', 'mlee'][Math.floor(rand() * 4)];
    const status = source === 'web.log' ? [200, 301, 404, 500][Math.floor(rand() * 4)] : null;
    return {
      id: `e${i}`,
      time: NOW - Math.floor((i / 137) * 24 * HOUR),
      host: `host-${(i % 4) + 1}`,
      source,
      sourcetype: source === 'web.log' ? 'access' : source === 'auth.log' ? 'syslog' : 'firewall',
      index: 'main',
      raw: `${source} user=${user}${status ? ' status=' + status : ''} message "line ${i} <b>not markup</b>"`,
      fields: { user, ...(status ? { status } : {}), bytes: Math.floor(rand() * 5000) }
    };
  });

  const eventsService = (() => {
    const e = emitter();
    return {
      status: () => ready,
      subscribe: e.subscribe,
      __emitter: e,
      count: async () => events.length,
      histogram: async (_range, buckets) => {
        const out = Array.from({ length: buckets }, (_, b) => ({ time: NOW - (buckets - b) * HOUR, count: 0 }));
        for (const ev of events) {
          const idx = Math.min(buckets - 1, Math.max(0, buckets - 1 - Math.floor((NOW - ev.time) / HOUR)));
          out[idx].count++;
        }
        return out;
      },
      topValues: async (field, _range, limit) => {
        const map = new Map();
        for (const ev of events) map.set(ev[field], (map.get(ev[field]) ?? 0) + 1);
        return [...map].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count).slice(0, limit);
      },
      get: async (id) => events.find((ev) => ev.id === id) ?? null
    };
  })();

  const searchService = (() => {
    const e = emitter();
    let history = [];
    let n = 0;
    return {
      status: () => ready,
      subscribe: e.subscribe,
      __emitter: e,
      async run({ query, rangeSpec, page, pageSize, signal }) {
        const delay = /slow|in-flight/.test(query) ? 700 : 150;
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, delay);
          signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
        });
        if (signal?.aborted) return { ok: false, code: 'cancelled', message: 'Cancelled.' };
        if (query.includes('FAIL')) {
          history = [{ id: `h${++n}`, time: Date.now(), query, rangeSpec, status: 'failed', message: 'Syntax error.', resultCount: null, durationMs: 40 }, ...history];
          e.emit();
          return { ok: false, code: 'error', message: 'Syntax error near "FAIL".' };
        }
        const match = /source="([^"]+)"/.exec(query);
        const rows = events.filter((ev) => !match || ev.source === match[1]).sort((a, b) => b.time - a.time);
        history = [{ id: `h${++n}`, time: Date.now(), query, rangeSpec, status: 'completed', message: '', resultCount: rows.length, durationMs: 40 }, ...history];
        e.emit();
        const fields = ['host', 'source', 'user', 'status', 'bytes'].map((name) => {
          const counts = new Map();
          for (const ev of rows) {
            const v = name in ev ? ev[name] : ev.fields[name];
            if (v !== undefined && v !== null) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
          }
          return { name, type: name === 'bytes' || name === 'status' ? 'number' : 'string', distinct: counts.size, coverage: 1, top: [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count).slice(0, 3) };
        });
        const statistics = /stats/.test(query)
          ? { columns: ['source', 'count'], rows: sources.map((s) => [s, rows.filter((r) => r.source === s).length]) }
          : undefined;
        return { ok: true, events: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, fields, statistics };
      },
      history: () => history,
      removeHistory(id) {
        history = history.filter((h) => h.id !== id);
        e.emit();
      },
      clearHistory() {
        history = [];
        e.emit();
      }
    };
  })();

  const dataSourcesService = (() => {
    const e = emitter();
    let list = [
      { id: 'ds1', name: 'Auth log', type: 'File monitor', state: 'active', eventCount: 46, lastEvent: NOW - 60_000, detail: '/var/log/auth.log' },
      { id: 'ds2', name: 'Perimeter firewall', type: 'Syslog', state: 'error', eventCount: 0, lastEvent: null, detail: 'udp/514' }
    ];
    return {
      status: () => ready,
      subscribe: e.subscribe,
      __emitter: e,
      types: () => [
        { id: 'file', label: 'File monitor', description: 'Reads new lines from a file.' },
        { id: 'syslog', label: 'Syslog', description: 'Receives syslog messages.' }
      ],
      list: () => list,
      async add(draft) {
        if (draft.name.toLowerCase() === 'dup') return { ok: false, code: 'duplicate', message: 'A data source with that name already exists.' };
        list = [...list, { id: `ds${list.length + 1}`, name: draft.name, type: draft.type, state: 'idle', eventCount: 0, lastEvent: null, detail: draft.description }];
        e.emit();
        return { ok: true };
      },
      async remove(id) {
        list = list.filter((s) => s.id !== id);
        e.emit();
        return { ok: true };
      }
    };
  })();

  const alertsService = (() => {
    const e = emitter();
    let list = [
      { id: 'a1', time: NOW - 5 * 60_000, severity: 'critical', title: 'Repeated failed root logins', source: 'auth.log', state: 'new', description: '42 failed attempts in 5 minutes.' },
      { id: 'a2', time: NOW - 30 * 60_000, severity: 'high', title: 'Outbound connection to unknown host', source: 'fw.log', state: 'new', description: 'Connection to a host not seen before.' },
      { id: 'a3', time: NOW - 2 * HOUR, severity: 'medium', title: 'Spike in HTTP 500 responses', source: 'web.log', state: 'acknowledged', description: 'Error rate above baseline.' },
      { id: 'a4', time: NOW - 5 * HOUR, severity: 'low', title: 'New admin account created', source: 'auth.log', state: 'closed', description: 'Account svc-backup.' },
      { id: 'a5', time: NOW - 9 * HOUR, severity: 'info', title: 'Log rotation completed', source: 'auth.log', state: 'new', description: '' }
    ];
    return {
      status: () => ready,
      subscribe: e.subscribe,
      __emitter: e,
      list: () => list,
      counts: () => {
        const c = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
        for (const a of list) if (a.state !== 'closed') c[a.severity]++;
        return c;
      },
      async setState(id, state) {
        list = list.map((a) => (a.id === id ? { ...a, state } : a));
        e.emit();
        return { ok: true };
      }
    };
  })();

  const timelineService = (() => {
    const e = emitter();
    const incidents = [
      { id: 'i1', title: 'INC-1: Credential stuffing', severity: 'critical', start: NOW - 3 * HOUR, end: null },
      { id: 'i2', title: 'INC-2: Port scan', severity: 'low', start: NOW - 8 * HOUR, end: NOW - 7 * HOUR }
    ];
    const entries = {
      i1: [
        { id: 't1', time: NOW - 3 * HOUR, kind: 'event', severity: null, title: 'First failed login', detail: 'user=root from 203.0.113.9', source: 'auth.log' },
        { id: 't2', time: NOW - 3 * HOUR + 2 * 60_000, kind: 'event', severity: 'low', title: 'Burst of failures', detail: '', source: 'auth.log' },
        { id: 't3', time: NOW - 2 * HOUR, kind: 'alert', severity: 'critical', title: 'Alert raised', detail: 'Repeated failed root logins', source: 'detection' },
        { id: 't4', time: NOW - 2 * HOUR + 60_000, kind: 'note', severity: null, title: 'Analyst note', detail: 'Blocked the source address.', source: 'analyst' },
        { id: 't5', time: NOW - HOUR, kind: 'event', severity: 'high', title: 'Successful login after failures', detail: 'user=jdoe', source: 'auth.log' }
      ],
      i2: [{ id: 't6', time: NOW - 8 * HOUR, kind: 'event', severity: 'info', title: 'SYN scan detected', detail: '', source: 'fw.log' }]
    };
    return {
      status: () => ready,
      subscribe: e.subscribe,
      __emitter: e,
      incidents: () => incidents,
      entries: async (id) => entries[id] ?? []
    };
  })();

  const all = { events: eventsService, search: searchService, dataSources: dataSourcesService, alerts: alertsService, timeline: timelineService };
  window.__fixture = {
    /** Total subscribers across the fixture services (the registry subscribes to each one). */
    subscribers: () => Object.values(all).reduce((n, s) => n + s.__emitter.fns.size, 0)
  };
  sys.centaurySentinel.services.replace(all);
  return true;
}
