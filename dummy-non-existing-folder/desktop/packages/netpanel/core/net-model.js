/**
 * Network & Firewall state schema, validation and selectors. DOM-free.
 *
 * The shape below is the contract shared by the panel, the tray icon, `netstat` and game logic. Everything is
 * plain data so a stage can seed it and a save can serialise it.
 *
 * @typedef {'TCP' | 'UDP'} Protocol
 * @typedef {'Inbound' | 'Outbound'} Direction
 *
 * @typedef {object} AdapterState  the external network adapter ("Local Area Connection")
 * @property {boolean} enabled        false after the player presses Disable (host isolation)
 * @property {string} ip              the adapter's address, e.g. "192.168.1.20" (shown as "—" when not connected)
 * @property {number} speedMbps       negotiated link speed, e.g. 100
 * @property {number | null} connectedSince  epoch ms when the link last came up; null while not connected
 * @property {number} packetsSent
 * @property {number} packetsReceived
 *
 * @typedef {object} LinkState  the physical cable, owned by the hardware / scene, read-only in the panel
 * @property {boolean} plugged
 *
 * @typedef {object} FirewallState
 * @property {boolean} on
 * @property {boolean} blockAllExceptions  "Don't allow exceptions": every rule is inactive, rule values are kept
 * @property {boolean} notifyOnBlock
 *
 * @typedef {object} FirewallRule
 * @property {string} id
 * @property {string} name
 * @property {number} port            1..65535
 * @property {Protocol} protocol
 * @property {Direction} direction
 * @property {boolean} enabled        the rule's own checkbox
 * @property {boolean} isBuiltIn      built-in rules can be unchecked but never deleted
 * @property {string} path            program path shown in Properties ("" when the rule is port-only)
 * @property {string} description
 *
 * @typedef {object} NetState
 * @property {AdapterState} adapter
 * @property {LinkState} link
 * @property {FirewallState} firewall
 * @property {readonly FirewallRule[]} rules
 *
 * @typedef {'connected' | 'disabled' | 'unplugged'} ConnectionStatus
 */

export const PROTOCOLS = Object.freeze(['TCP', 'UDP']);
export const DIRECTIONS = Object.freeze(['Inbound', 'Outbound']);
/** Loopback is not part of the adapter: it stays up whatever the adapter, cable or firewall do. */
export const LOOPBACK = Object.freeze({ ip: '127.0.0.1', hosts: Object.freeze(['localhost', '127.0.0.1', '::1']) });

/** Text shown for each connection status, exactly as the Connection tab and the tray tooltip print it. */
export const STATUS_TEXT = Object.freeze({
  connected: 'Connected',
  disabled: 'Disabled',
  unplugged: 'Network cable unplugged'
});

/** Placeholder for values that do not exist while the adapter is down. */
export const NO_VALUE = '\u2014';

/** Event names emitted by the store. Payloads are documented in design.md "Event contract". */
export const EVENTS = Object.freeze({
  adapterToggled: 'adapter:toggled',
  linkChanged: 'link:changed',
  firewallChanged: 'firewall:changed',
  ruleChanged: 'rule:changed',
  ruleDeleted: 'rule:deleted'
});

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = message => {
  throw new TypeError(`Network & Firewall: ${message}`);
};
const bool = (value, name) => (typeof value === 'boolean' ? value : fail(`${name} must be a boolean`));
const count = (value, name) => (Number.isSafeInteger(value) && value >= 0 ? value : fail(`${name} must be a non-negative integer`));
const text = (value, name, max = 260) => (typeof value === 'string' && value.length <= max ? value : fail(`${name} must be a string of at most ${max} characters`));

/**
 * Validate and copy one rule. Used for seeded and injected rules (a trust boundary: stage files and game code).
 * @param {any} raw
 * @returns {Readonly<FirewallRule>}
 */
export function normalizeRule(raw) {
  if (!isObject(raw)) fail('a rule must be an object');
  const id = text(raw.id, 'rule.id', 64);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) fail(`rule.id "${id}" may only contain letters, digits, ".", "_" and "-"`);
  const port = raw.port;
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`rule "${id}": port must be an integer from 1 to 65535`);
  if (!PROTOCOLS.includes(raw.protocol)) fail(`rule "${id}": protocol must be TCP or UDP`);
  if (!DIRECTIONS.includes(raw.direction)) fail(`rule "${id}": direction must be Inbound or Outbound`);
  return Object.freeze({
    id,
    name: text(raw.name, `rule "${id}" name`, 80),
    port,
    protocol: raw.protocol,
    direction: raw.direction,
    enabled: bool(raw.enabled, `rule "${id}" enabled`),
    isBuiltIn: bool(raw.isBuiltIn ?? false, `rule "${id}" isBuiltIn`),
    path: text(raw.path ?? '', `rule "${id}" path`),
    description: text(raw.description ?? '', `rule "${id}" description`, 600)
  });
}

/**
 * Validate a list of rules: each rule is normalised and ids must be unique.
 * @param {any} list
 * @returns {readonly Readonly<FirewallRule>[]}
 */
export function normalizeRules(list) {
  if (!Array.isArray(list)) fail('rules must be an array');
  const seen = new Set();
  const rules = list.map(normalizeRule);
  for (const rule of rules) {
    if (seen.has(rule.id)) fail(`duplicate rule id "${rule.id}"`);
    seen.add(rule.id);
  }
  return Object.freeze(rules);
}

/**
 * Validate and copy a full state. Missing optional counters default to 0, `connectedSince` to null.
 * @param {any} raw
 * @returns {Readonly<NetState>}
 */
export function normalizeState(raw) {
  if (!isObject(raw)) fail('state must be an object');
  const { adapter, link, firewall } = raw;
  if (!isObject(adapter)) fail('adapter must be an object');
  if (!isObject(link)) fail('link must be an object');
  if (!isObject(firewall)) fail('firewall must be an object');
  const speed = adapter.speedMbps;
  if (typeof speed !== 'number' || !Number.isFinite(speed) || speed <= 0) fail('adapter.speedMbps must be a positive number');
  const since = adapter.connectedSince ?? null;
  if (since !== null && !Number.isFinite(since)) fail('adapter.connectedSince must be a timestamp or null');
  return Object.freeze({
    adapter: Object.freeze({
      enabled: bool(adapter.enabled, 'adapter.enabled'),
      ip: text(adapter.ip, 'adapter.ip', 45),
      speedMbps: speed,
      connectedSince: since,
      packetsSent: count(adapter.packetsSent ?? 0, 'adapter.packetsSent'),
      packetsReceived: count(adapter.packetsReceived ?? 0, 'adapter.packetsReceived')
    }),
    link: Object.freeze({ plugged: bool(link.plugged, 'link.plugged') }),
    firewall: Object.freeze({
      on: bool(firewall.on, 'firewall.on'),
      blockAllExceptions: bool(firewall.blockAllExceptions, 'firewall.blockAllExceptions'),
      notifyOnBlock: bool(firewall.notifyOnBlock, 'firewall.notifyOnBlock')
    }),
    rules: normalizeRules(raw.rules ?? [])
  });
}

// ---------------------------------------------------------------------------------------------- selectors

/**
 * Disabled wins over unplugged: a disabled adapter does not report its cable, as on the real thing.
 * @param {NetState} state
 * @returns {ConnectionStatus}
 */
export function connectionStatus(state) {
  if (!state.adapter.enabled) return 'disabled';
  if (!state.link.plugged) return 'unplugged';
  return 'connected';
}

/** @param {NetState} state */
export const isConnected = state => connectionStatus(state) === 'connected';

/**
 * Whether a rule currently lets traffic through. A rule is effective only while the firewall is on, exceptions
 * are allowed, and its own checkbox is checked. (With the firewall off nothing is filtered, see isTrafficAllowed.)
 * @param {NetState['firewall']} firewall
 * @param {FirewallRule} rule
 */
export function isRuleEffective(firewall, rule) {
  return firewall.on && !firewall.blockAllExceptions && rule.enabled;
}

/**
 * Whether external traffic on a port passes. Gameplay model (see design.md deviations): with the firewall on,
 * both directions are default-deny and only effective rules open a port; with it off everything passes.
 * External traffic also needs a connected adapter. Loopback is never filtered and never needs the adapter.
 * @param {NetState} state
 * @param {{ port: number, protocol: Protocol, direction: Direction, host?: string }} traffic
 */
export function isTrafficAllowed(state, { port, protocol, direction, host }) {
  if (host !== undefined && isLoopbackHost(host)) return true;
  if (!isConnected(state)) return false;
  if (!state.firewall.on) return true;
  return state.rules.some(rule => rule.port === port && rule.protocol === protocol && rule.direction === direction && isRuleEffective(state.firewall, rule));
}

/** @param {string} host */
export function isLoopbackHost(host) {
  const name = String(host).trim().toLowerCase().replace(/^\[|\]$/g, '');
  return LOOPBACK.hosts.includes(name) || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name);
}

/**
 * Whether a host can be reached at all (ignoring ports). Loopback always; anything else only while connected.
 * This is what keeps the local web server reachable after Disable.
 * @param {NetState} state
 * @param {string} host
 */
export function isHostReachable(state, host) {
  return isLoopbackHost(host) || isConnected(state);
}

/** Rules that let traffic through right now (empty while the firewall is off: it filters nothing then). */
export function effectiveRules(state) {
  return state.rules.filter(rule => isRuleEffective(state.firewall, rule));
}

// ---------------------------------------------------------------------------------------------- formatting

/** "100.0 Mbps", "10.0 Mbps", "1.0 Gbps". */
export function formatSpeed(mbps) {
  return mbps >= 1000 ? `${(mbps / 1000).toFixed(1)} Gbps` : `${mbps.toFixed(1)} Mbps`;
}

/** hh:mm:ss from milliseconds. Hours keep counting past 24 (a server can stay up for days). */
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = n => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

/** Packet counters with thousands separators, independent of the browser locale ("1,234,567"). */
export function formatCount(n) {
  return String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * The four Connection-tab values for a state at time `now`.
 * @param {NetState} state
 * @param {number} now epoch ms
 */
export function connectionSummary(state, now) {
  const status = connectionStatus(state);
  const up = status === 'connected';
  return {
    status,
    statusText: STATUS_TEXT[status],
    duration: up && state.adapter.connectedSince !== null ? formatDuration(now - state.adapter.connectedSince) : NO_VALUE,
    speed: up ? formatSpeed(state.adapter.speedMbps) : NO_VALUE,
    ip: up ? state.adapter.ip : NO_VALUE
  };
}

/** Tray tooltip, e.g. "Local Area Connection – Speed: 100.0 Mbps, Status: Connected". */
export function trayTooltip(state) {
  const status = connectionStatus(state);
  const speed = status === 'connected' ? `Speed: ${formatSpeed(state.adapter.speedMbps)}, ` : '';
  return `Local Area Connection \u2013 ${speed}Status: ${STATUS_TEXT[status]}`;
}
