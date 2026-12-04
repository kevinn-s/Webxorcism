/**
 * Keeps the Network & Firewall panel and the simulated network in step (stage2 task 10.4).
 *
 * The panel owns its own store, written for a desktop with no game. The game's truth is `sim.network`: `netstat`,
 * the objectives and the boot loop read it. This bridge copies in both directions:
 *  - what the player does in the panel (disable the adapter, turn the firewall off, delete or disable a rule)
 *    becomes the matching sim action;
 *  - what the sim does (the LAN key in the boot loop, a stage jump) is written into the panel, without events.
 *
 * Only src/bridge/ touches the desktop's objects.
 */
import type { GameState } from '../core/game-state';
import type { SimAction } from '../core/sim/actions';
import type { SimKernel } from '../core/sim/kernel';
import type { SimNetwork } from '../core/sim/model';
import type { Store } from '../core/store';

interface PanelRule {
  id: string;
  enabled: boolean;
  isBuiltIn: boolean;
}
interface PanelState {
  adapter: { enabled: boolean; ip: string; speedMbps: number };
  link: { plugged: boolean };
  firewall: { on: boolean; blockAllExceptions: boolean; notifyOnBlock: boolean };
  rules: readonly PanelRule[];
}
export interface PanelStore {
  getState(): PanelState;
  subscribe(fn: (state: PanelState, reason: string) => void): () => void;
  seed(partial: Record<string, unknown>): void;
}

export interface NetpanelBridge {
  dispose(): void;
}

/** The sim actions that bring the sim in line with the panel. Empty when they already agree. */
export function actionsFromPanel(panel: PanelState, net: SimNetwork): SimAction[] {
  const out: SimAction[] = [];
  if (panel.adapter.enabled !== net.adapter.enabled) out.push({ t: 'net/set-adapter', enabled: panel.adapter.enabled });
  if (panel.link.plugged !== net.link.plugged) out.push({ t: 'net/set-lan', plugged: panel.link.plugged });
  if (panel.firewall.on !== net.firewall.on || panel.firewall.blockAllExceptions !== net.firewall.blockAllExceptions) {
    out.push({ t: 'fw/set', on: panel.firewall.on, blockAllExceptions: panel.firewall.blockAllExceptions });
  }
  const panelIds = new Set(panel.rules.map((r) => r.id));
  for (const rule of net.rules) if (!panelIds.has(rule.id) && !rule.isBuiltIn) out.push({ t: 'fw/delete-rule', id: rule.id });
  for (const rule of panel.rules) {
    const known = net.rules.find((r) => r.id === rule.id);
    if (known && known.enabled !== rule.enabled) out.push({ t: 'fw/set-rule-enabled', id: rule.id, enabled: rule.enabled });
  }
  return out;
}

/** Whether the panel already shows what the sim holds. */
export function panelMatches(panel: PanelState, net: SimNetwork): boolean {
  if (actionsFromPanel(panel, net).length) return false;
  return net.rules.length === panel.rules.length && net.rules.every((r) => panel.rules.some((p) => p.id === r.id));
}

export function startNetpanelBridge(deps: { panel: PanelStore; store: Store<GameState>; kernel: SimKernel }): NetpanelBridge {
  let syncing = false;
  const guarded = (fn: () => void) => {
    if (syncing) return;
    syncing = true;
    try {
      fn();
    } finally {
      syncing = false;
    }
  };

  const toPanel = () =>
    guarded(() => {
      const net = deps.store.getState().sim.network;
      if (panelMatches(deps.panel.getState(), net)) return;
      deps.panel.seed({
        adapter: { enabled: net.adapter.enabled, ip: net.adapter.ip, speedMbps: net.adapter.speedMbps },
        link: { plugged: net.link.plugged },
        firewall: { on: net.firewall.on, blockAllExceptions: net.firewall.blockAllExceptions, notifyOnBlock: net.firewall.notifyOnBlock },
        rules: net.rules.map((r) => ({ ...r })),
      });
    });

  const toSim = (state: PanelState, reason: string) => {
    if (reason === 'seed' || reason === 'traffic') return;
    guarded(() => {
      for (const action of actionsFromPanel(state, deps.store.getState().sim.network)) deps.kernel.step(action);
    });
    // The sim can refuse an action (a built-in rule cannot be deleted); the panel then shows the sim's truth again.
    toPanel();
  };

  toPanel();
  const offPanel = deps.panel.subscribe(toSim);
  let lastNet = deps.store.getState().sim.network;
  const offStore = deps.store.subscribe((state) => {
    if (state.sim.network === lastNet) return;
    lastNet = state.sim.network;
    toPanel();
  });
  return {
    dispose() {
      offPanel();
      offStore();
    },
  };
}
