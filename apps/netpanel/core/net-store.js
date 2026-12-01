import { EVENTS, isConnected, normalizeRule, normalizeState } from './net-model.js';

/**
 * The single source of truth for adapter, link, firewall and exception rules. DOM-free.
 *
 * Readers (the panel, the tray icon, `netstat`, game logic) call `getState()` and `subscribe()`. State only
 * changes through the methods below. Each method that changes something the game cares about emits one of the
 * contract events (design.md "Event contract") after the state is updated, so a listener that calls
 * `getState()` already sees the new values.
 *
 * @typedef {import('./net-model.js').NetState} NetState
 * @typedef {{ type: string, detail: Record<string, unknown> }} NetEvent
 * @typedef {'adapter' | 'link' | 'commit' | 'traffic' | 'seed'} ChangeReason
 *
 * @typedef {object} CommitChanges  staged edits from the property sheet (or the same edits made by game logic)
 * @property {Partial<NetState['firewall']>} [firewall]
 * @property {Record<string, boolean>} [rules]  rule id -> enabled
 * @property {string[]} [deleted]               rule ids to delete (built-in rules are refused)
 */

/**
 * @param {{ initial: any, now?: () => number }} options
 */
export function createNetStore({ initial, now = Date.now }) {
  const baseline = normalizeState(initial);
  let state = withClock(null, baseline, now());
  /** @type {Set<(state: NetState, reason: ChangeReason) => void>} */
  const subscribers = new Set();
  /** @type {Map<string, Set<(detail: any) => void>>} */
  const listeners = new Map();
  /** @type {Set<(event: NetEvent) => void>} */
  const anyListeners = new Set();

  const report = (what, error) => console.error(`Network & Firewall ${what} failed`, error);

  /**
   * @param {NetState} next
   * @param {ChangeReason} reason
   * @param {NetEvent[]} [events]
   */
  function set(next, reason, events = []) {
    state = next;
    for (const fn of [...subscribers]) {
      try {
        fn(state, reason);
      } catch (error) {
        report('subscriber', error);
      }
    }
    for (const event of events) {
      for (const fn of [...(listeners.get(event.type) ?? [])]) {
        try {
          fn(event.detail);
        } catch (error) {
          report(`"${event.type}" listener`, error);
        }
      }
      for (const fn of [...anyListeners]) {
        try {
          fn(event);
        } catch (error) {
          report('event bridge', error);
        }
      }
    }
  }

  /** @param {NetState} next */
  const freeze = next => Object.freeze({ ...next });

  const api = {
    /** @returns {NetState} a frozen snapshot */
    getState: () => state,

    /**
     * Called after every change with the new state and why it changed. Returns an unsubscribe function.
     * @param {(state: NetState, reason: ChangeReason) => void} fn
     */
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },

    /**
     * Listen to one contract event, e.g. `store.on('rule:deleted', ({ id }) => ...)`. Returns an off function.
     * @param {string} type
     * @param {(detail: any) => void} fn
     */
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
      return () => listeners.get(type)?.delete(fn);
    },

    /** Every contract event as `{ type, detail }`, in emission order (used to bridge onto `sys.events`). */
    onAny(fn) {
      anyListeners.add(fn);
      return () => anyListeners.delete(fn);
    },

    /**
     * Disable / Enable the external adapter. Acts immediately (not staged). Loopback is unaffected.
     * @param {boolean} enabled
     * @returns {boolean} whether anything changed
     */
    setAdapterEnabled(enabled) {
      if (typeof enabled !== 'boolean') throw new TypeError('setAdapterEnabled expects a boolean');
      if (state.adapter.enabled === enabled) return false;
      const next = withClock(state, freeze({ ...state, adapter: Object.freeze({ ...state.adapter, enabled }) }), now());
      set(next, 'adapter', [{ type: EVENTS.adapterToggled, detail: { enabled } }]);
      return true;
    },

    /**
     * The physical cable. Driven by the scene (LAN cable hotspot) or a stage, never by the panel.
     * @param {boolean} plugged
     * @returns {boolean} whether anything changed
     */
    setLinkPlugged(plugged) {
      if (typeof plugged !== 'boolean') throw new TypeError('setLinkPlugged expects a boolean');
      if (state.link.plugged === plugged) return false;
      const next = withClock(state, freeze({ ...state, link: Object.freeze({ plugged }) }), now());
      set(next, 'link', [{ type: EVENTS.linkChanged, detail: { plugged } }]);
      return true;
    },

    /**
     * Add packets to the adapter counters. Ignored while the adapter is not connected (no external traffic).
     * @param {{ sent?: number, received?: number }} packets
     */
    recordTraffic({ sent = 0, received = 0 } = {}) {
      if (!isConnected(state)) return false;
      const add = (value, n) => value + (Number.isSafeInteger(n) && n > 0 ? n : 0);
      const adapter = state.adapter;
      const packetsSent = add(adapter.packetsSent, sent);
      const packetsReceived = add(adapter.packetsReceived, received);
      if (packetsSent === adapter.packetsSent && packetsReceived === adapter.packetsReceived) return false;
      set(freeze({ ...state, adapter: Object.freeze({ ...adapter, packetsSent, packetsReceived }) }), 'traffic');
      return true;
    },

    /**
     * Apply staged firewall and rule edits in one step, then emit `firewall:changed`, `rule:changed` (per rule)
     * and `rule:deleted` (per rule), in that order. Unknown rule ids are skipped (the rule may have been removed
     * by the game while the dialog was open). Built-in rules are never deleted.
     * @param {CommitChanges} changes
     * @returns {{ changed: boolean, refused: string[] }}
     */
    commit({ firewall, rules, deleted } = {}) {
      /** @type {NetEvent[]} */
      const events = [];
      const refused = [];
      let nextFirewall = state.firewall;
      if (firewall) {
        const merged = { ...state.firewall };
        for (const key of /** @type {const} */ (['on', 'blockAllExceptions', 'notifyOnBlock'])) {
          if (firewall[key] === undefined) continue;
          if (typeof firewall[key] !== 'boolean') throw new TypeError(`firewall.${key} must be a boolean`);
          merged[key] = firewall[key];
        }
        if (merged.on !== state.firewall.on || merged.blockAllExceptions !== state.firewall.blockAllExceptions || merged.notifyOnBlock !== state.firewall.notifyOnBlock) {
          nextFirewall = Object.freeze(merged);
          events.push({ type: EVENTS.firewallChanged, detail: { on: merged.on, blockAllExceptions: merged.blockAllExceptions, notifyOnBlock: merged.notifyOnBlock } });
        }
      }
      const remove = new Set();
      for (const id of deleted ?? []) {
        const rule = state.rules.find(r => r.id === id);
        if (!rule) continue;
        if (rule.isBuiltIn) refused.push(id);
        else remove.add(id);
      }
      const ruleEvents = [];
      const nextRules = [];
      for (const rule of state.rules) {
        if (remove.has(rule.id)) continue;
        const wanted = rules?.[rule.id];
        if (typeof wanted === 'boolean' && wanted !== rule.enabled) {
          nextRules.push(Object.freeze({ ...rule, enabled: wanted }));
          ruleEvents.push({ type: EVENTS.ruleChanged, detail: { id: rule.id, enabled: wanted } });
        } else nextRules.push(rule);
      }
      events.push(...ruleEvents);
      for (const id of remove) events.push({ type: EVENTS.ruleDeleted, detail: { id } });
      if (!events.length) return { changed: false, refused };
      set(freeze({ ...state, firewall: nextFirewall, rules: Object.freeze(nextRules) }), 'commit', events);
      return { changed: true, refused };
    },

    /** Shorthand for game logic: `commit({ firewall: partial })`. */
    setFirewall: partial => api.commit({ firewall: partial }).changed,
    /** Shorthand for game logic: `commit({ rules: { [id]: enabled } })`. */
    setRuleEnabled: (id, enabled) => api.commit({ rules: { [id]: enabled } }).changed,
    /** Shorthand for game logic: `commit({ deleted: [id] })`. Returns false for built-in or unknown rules. */
    deleteRule: id => api.commit({ deleted: [id] }).changed,

    // ------------------------------------------------------------------------------------------ stage hooks

    /**
     * Stage initializer: replace slices of the state, e.g. `seed({ firewall: { on: false } })` for Stage 2.
     * `adapter`, `link` and `firewall` are merged field by field; `rules`, when given, replaces the whole list.
     * Seeding sets initial conditions, so it emits no contract events (subscribers are still notified).
     * Throws a TypeError, and changes nothing, if the result is not a valid state.
     * @param {{ adapter?: object, link?: object, firewall?: object, rules?: object[] }} partial
     */
    seed(partial = {}) {
      const merged = normalizeState({
        adapter: { ...state.adapter, ...(partial.adapter ?? {}) },
        link: { ...state.link, ...(partial.link ?? {}) },
        firewall: { ...state.firewall, ...(partial.firewall ?? {}) },
        rules: partial.rules ?? state.rules
      });
      const keepSince = partial.adapter && 'connectedSince' in partial.adapter;
      set(withClock(keepSince ? null : state, merged, now(), keepSince), 'seed');
    },

    /**
     * Stage hook: add a rule the player did not create (e.g. a malicious backdoor exception). Players never add
     * rules; only stages and game logic call this. Throws on an invalid rule or a duplicate id.
     * @param {object} rule
     */
    injectRule(rule) {
      const normalized = normalizeRule(rule);
      if (state.rules.some(r => r.id === normalized.id)) throw new TypeError(`Network & Firewall: duplicate rule id "${normalized.id}"`);
      set(freeze({ ...state, rules: Object.freeze([...state.rules, normalized]) }), 'seed');
    },

    /** Back to the state the store was created with (placeholder data until the stages seed their own). */
    reset() {
      set(withClock(null, baseline, now()), 'seed');
    }
  };
  return api;
}

/**
 * Keep `adapter.connectedSince` in step with the connection: set when the link comes up, null while it is down.
 * @param {NetState | null} prev   null when there is no previous state to compare with
 * @param {NetState} next
 * @param {number} t
 * @param {boolean} [keepSeeded]  a seed gave an explicit connectedSince: keep it while connected
 */
function withClock(prev, next, t, keepSeeded = false) {
  const up = isConnected(next);
  const wasUp = prev ? isConnected(prev) : false;
  let since = next.adapter.connectedSince;
  if (!up) since = null;
  else if (keepSeeded && since !== null) since = next.adapter.connectedSince;
  else if (!wasUp || since === null) since = prev === null && since !== null ? since : t;
  if (since === next.adapter.connectedSince) return next;
  return Object.freeze({ ...next, adapter: Object.freeze({ ...next.adapter, connectedSince: since }) });
}
