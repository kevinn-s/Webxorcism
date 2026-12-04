import { describe, expect, it } from 'vitest';
import { startFsWatch, volumeOfPosix } from '../../src/bridge/fs-watch';
import { actionsFromPanel, panelMatches, startNetpanelBridge, type PanelStore } from '../../src/bridge/netpanel';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import { createSimKernel } from '../../src/core/sim/kernel';
import { createStore } from '../../src/core/store';
import { seedStage1Sim } from '../../src/game/stage1/sim-seed';
import { STAGE2_RULES } from '../../src/game/stage2/rules';

describe('fs-watch', () => {
  it('maps terminal paths to volume paths', () => {
    expect(volumeOfPosix('/var/www/html')).toBe('C:/var/www/html');
    expect(volumeOfPosix('/mnt/e/Recovered/a.txt')).toBe('E:/Recovered/a.txt');
    expect(volumeOfPosix('/mnt/e')).toBe('E:/');
  });

  it('reports existence on start and after a change, one fact per path, and ignores an unmounted drive', async () => {
    const files = new Set(['C:/a', 'C:/b']);
    const vfs = Object.assign(new EventTarget(), {
      exists: (p: string) => {
        if (p.startsWith('E:')) throw new Error('no such drive');
        return files.has(p);
      },
    });
    const store = createStore<GameState>(defaultGameState(), { freeze: true });
    startFsWatch({ vfs, store, paths: ['/a', '/b', '/mnt/e/x', '/a'] });
    expect(store.getState().game.watch).toEqual({ '/a': { exists: true }, '/b': { exists: true }, '/mnt/e/x': { exists: false } });
    files.delete('C:/a');
    vfs.dispatchEvent(new Event('change'));
    vfs.dispatchEvent(new Event('change'));
    await Promise.resolve();
    expect(store.getState().game.watch['/a']).toEqual({ exists: false });
    expect(store.getState().game.watch['/b']).toEqual({ exists: true });
  });
});

describe('netpanel bridge', () => {
  const panelOf = (net: ReturnType<typeof seedStage1Sim>['network']) => ({
    adapter: { enabled: net.adapter.enabled, ip: net.adapter.ip, speedMbps: net.adapter.speedMbps },
    link: { plugged: net.link.plugged },
    firewall: { on: net.firewall.on, blockAllExceptions: net.firewall.blockAllExceptions, notifyOnBlock: net.firewall.notifyOnBlock },
    rules: net.rules.map((r) => ({ id: r.id, enabled: r.enabled, isBuiltIn: r.isBuiltIn })),
  });

  it('turns what the panel shows into sim actions, and nothing when they agree', () => {
    const net = seedStage1Sim().network;
    expect(actionsFromPanel(panelOf(net), net)).toEqual([]);
    expect(panelMatches(panelOf(net), net)).toBe(true);
    const p = panelOf(net);
    p.adapter.enabled = false;
    p.link.plugged = false;
    p.firewall.on = !p.firewall.on;
    p.rules = p.rules.filter((r) => r.isBuiltIn).map((r) => ({ ...r, enabled: !r.enabled }));
    const types = actionsFromPanel(p, net).map((a) => a.t);
    expect(types).toContain('net/set-adapter');
    expect(types).toContain('net/set-lan');
    expect(types).toContain('fw/set');
    expect(types).toContain('fw/set-rule-enabled');
    expect(types).toContain('fw/delete-rule');
  });

  it('follows the panel into the sim and the sim back into the panel without looping', () => {
    const store = createStore<GameState>({ ...defaultGameState(), sim: seedStage1Sim() }, { freeze: true });
    const bus = createBus<SeraEvents>({ onError: () => {} });
    const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });
    let panel = panelOf(store.getState().sim.network);
    const subs = new Set<(s: typeof panel, reason: string) => void>();
    const seeded: unknown[] = [];
    const fake: PanelStore = {
      getState: () => panel,
      subscribe: (fn) => (subs.add(fn), () => subs.delete(fn)),
      seed: (partial: Record<string, unknown>) => {
        seeded.push(partial);
        const p = partial as { adapter?: { enabled: boolean }; link?: { plugged: boolean } };
        panel = { ...panel, adapter: { ...panel.adapter, ...(p.adapter ?? {}) }, link: { ...panel.link, ...(p.link ?? {}) } };
        for (const fn of subs) fn(panel, 'seed');
      },
    };
    startNetpanelBridge({ panel: fake, store, kernel });
    // The player disables the adapter in the panel.
    panel = { ...panel, adapter: { ...panel.adapter, enabled: false } };
    for (const fn of subs) fn(panel, 'adapter');
    expect(store.getState().sim.network.adapter.enabled).toBe(false);
    // The boot loop unplugs the cable in the sim; the panel shows it.
    kernel.step({ t: 'net/set-lan', plugged: false });
    expect(panel.link.plugged).toBe(false);
    expect(store.getState().simLog.filter((a) => a.t === 'net/set-lan')).toHaveLength(1);
  });
});
