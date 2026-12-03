/**
 * A Terminal shell wired to a real game: the core built-ins plus the Stage 2 commands, over an in-memory
 * volume, with the story's sim, rules, bus and `sys.game` bridge. The commands are tested through `run(line)`,
 * the way a player types them.
 */
import { createGameBridge } from '../../src/bridge/game-bridge';
import { createBus } from '../../src/core/bus';
import type { SeraEvents } from '../../src/core/events';
import { defaultGameState, type GameState } from '../../src/core/game-state';
import type { SimAction } from '../../src/core/sim/actions';
import { createSimKernel } from '../../src/core/sim/kernel';
import { createStore } from '../../src/core/store';
import { installStage1Commands } from '../../src/game/stage1/commands/system';
import { seedStage1Sim } from '../../src/game/stage1/sim-seed';
import { createCommandEnv, installStage2Commands } from '../../src/game/stage2/commands';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import { BINARIES, HOSTS_PATH, poisonedHostsText } from '../../src/game/stage2/story';
import { registerCoreCommands } from '../../apps/terminal/core/commands.js';
import { createRegistry } from '../../apps/terminal/core/registry.js';
import { createShell, createSession } from '../../apps/terminal/core/shell.js';
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';
import { FakeVolume } from '../terminal/fake-volume.js';

const posixOf = (volumePath: string) => volumePath.replace(/^C:/i, '');

export function makeHarness(opts: { sim?: readonly SimAction[]; malware?: boolean; stage1?: boolean } = {}) {
  const store = createStore<GameState>({ ...defaultGameState(), sim: opts.stage1 ? seedStage1Sim() : seedStage2Sim() }, { freeze: true });
  const bus = createBus<SeraEvents>();
  const bridge = createGameBridge({ store, bus, now: () => 1000, examiner: 'test' });
  const kernel = createSimKernel({ store, bus, rules: STAGE2_RULES });
  const denied: { type: string; code?: string }[] = [];
  bus.on('sim:denied', (e) => denied.push({ type: e.type, ...(e.code ? { code: e.code } : {}) }));

  const fs = createPosixFs(new FakeVolume());
  for (const dir of ['/home/op', '/Triage', '/mnt/e/Backups']) fs.mkdir(dir, { parents: true });
  if (opts.malware !== false) {
    for (const b of BINARIES as readonly { path: string; content: string }[]) {
      fs.mkdir(posixOf(b.path).replace(/\/[^/]+$/, ''), { parents: true });
      fs.writeFile(posixOf(b.path), b.content);
    }
    fs.mkdir('/WINDOWS/system32/drivers/etc', { parents: true });
    fs.writeFile(posixOf(HOSTS_PATH), poisonedHostsText());
  }
  for (const action of opts.sim ?? []) kernel.step(action);

  const env = createCommandEnv({ store, kernel, rules: STAGE2_RULES, dispatch: (a) => bridge.dispatch(a) });
  const registry = createRegistry();
  registerCoreCommands(registry);
  installStage2Commands({ registry, env });
  installStage1Commands({ registry, env });
  const shell = createShell({ fs, registry, session: createSession({ cwd: '/home/op' }) });

  return {
    store,
    bus,
    fs,
    kernel,
    registry,
    denied,
    run: (line: string) => shell.run(line),
    /** Run one line with the shell clock fixed at `now` (story time), in a fresh session at the home directory. */
    runAt: (now: number, line: string) => createShell({ fs, registry, now: () => now, session: createSession({ cwd: '/home/op' }) }).run(line),
    sim: () => store.getState().sim,
    discoveries: () => Object.keys(store.getState().game.discoveries),
    step: (a: SimAction) => kernel.step(a),
  };
}

export type Harness = ReturnType<typeof makeHarness>;

/** Power on and boot: Safe Mode (the Stage 2 start) or a normal boot. */
export const SAFE_BOOT: SimAction[] = [{ t: 'net/set-lan', plugged: false }, { t: 'power/on' }, { t: 'power/off' }, { t: 'power/on' }, { t: 'boot', mode: 'safe' }];
export const NORMAL_BOOT: SimAction[] = [{ t: 'power/on' }, { t: 'boot', mode: 'normal' }];
