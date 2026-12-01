/**
 * Staged edits of the property sheet. Pure and DOM-free.
 *
 * A draft records only what the player changed: firewall fields, rule checkboxes and deleted rules. What the
 * sheet shows is the store state with the draft laid over it (`draftView`). Because the draft holds overrides
 * instead of a copy, changes the game makes while the sheet is open (an injected rule, a forced firewall-off)
 * still show up, and `prune` drops overrides that no longer differ from the store.
 *
 * @typedef {import('./net-model.js').NetState} NetState
 * @typedef {import('./net-model.js').FirewallRule} FirewallRule
 * @typedef {{
 *   firewall: Readonly<Partial<NetState['firewall']>>,
 *   rules: Readonly<Record<string, boolean>>,
 *   deleted: readonly string[]
 * }} Draft
 */

const FIREWALL_KEYS = /** @type {const} */ (['on', 'blockAllExceptions', 'notifyOnBlock']);

/** @returns {Draft} */
export const emptyDraft = () => Object.freeze({ firewall: Object.freeze({}), rules: Object.freeze({}), deleted: Object.freeze([]) });

/**
 * @param {Draft} draft
 * @param {'on' | 'blockAllExceptions' | 'notifyOnBlock'} key
 * @param {boolean} value
 * @returns {Draft}
 */
export function setFirewallField(draft, key, value) {
  if (!FIREWALL_KEYS.includes(key)) throw new TypeError(`unknown firewall field "${key}"`);
  return Object.freeze({ ...draft, firewall: Object.freeze({ ...draft.firewall, [key]: !!value }) });
}

/**
 * @param {Draft} draft
 * @param {string} id
 * @param {boolean} enabled
 * @returns {Draft}
 */
export function setRuleEnabled(draft, id, enabled) {
  return Object.freeze({ ...draft, rules: Object.freeze({ ...draft.rules, [id]: !!enabled }) });
}

/**
 * Stage the deletion of a custom rule. Built-in and unknown rules are left alone (the draft is returned as is).
 * @param {Draft} draft
 * @param {NetState} state
 * @param {string} id
 * @returns {Draft}
 */
export function deleteRule(draft, state, id) {
  const rule = state.rules.find(r => r.id === id);
  if (!rule || rule.isBuiltIn || draft.deleted.includes(id)) return draft;
  const rules = { ...draft.rules };
  delete rules[id];
  return Object.freeze({ ...draft, rules: Object.freeze(rules), deleted: Object.freeze([...draft.deleted, id]) });
}

/**
 * Drop overrides that equal the store state or point at rules that no longer exist.
 * @param {Draft} draft
 * @param {NetState} state
 * @returns {Draft}
 */
export function prune(draft, state) {
  const firewall = {};
  for (const key of FIREWALL_KEYS) {
    if (key in draft.firewall && draft.firewall[key] !== state.firewall[key]) firewall[key] = draft.firewall[key];
  }
  const byId = new Map(state.rules.map(r => [r.id, r]));
  const deleted = draft.deleted.filter(id => byId.has(id) && !byId.get(id).isBuiltIn);
  const rules = {};
  for (const [id, enabled] of Object.entries(draft.rules)) {
    const rule = byId.get(id);
    if (rule && !deleted.includes(id) && rule.enabled !== enabled) rules[id] = enabled;
  }
  return Object.freeze({ firewall: Object.freeze(firewall), rules: Object.freeze(rules), deleted: Object.freeze(deleted) });
}

/** Whether the draft would change anything if committed (drives the Apply button). */
export function isDirty(draft, state) {
  const p = prune(draft, state);
  return Object.keys(p.firewall).length > 0 || Object.keys(p.rules).length > 0 || p.deleted.length > 0;
}

/**
 * What the sheet shows: the store state with the draft laid over it.
 * @param {NetState} state
 * @param {Draft} draft
 * @returns {{ firewall: NetState['firewall'], rules: FirewallRule[] }}
 */
export function draftView(state, draft) {
  const deleted = new Set(draft.deleted);
  return {
    firewall: { ...state.firewall, ...draft.firewall },
    rules: state.rules.filter(r => !deleted.has(r.id)).map(r => (typeof draft.rules[r.id] === 'boolean' ? { ...r, enabled: draft.rules[r.id] } : r))
  };
}

/**
 * The draft in the shape `store.commit()` takes.
 * @param {Draft} draft
 * @param {NetState} state
 */
export function toCommit(draft, state) {
  const p = prune(draft, state);
  return { firewall: { ...p.firewall }, rules: { ...p.rules }, deleted: [...p.deleted] };
}
