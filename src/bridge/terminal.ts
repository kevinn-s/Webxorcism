/**
 * Handing the Terminal's command registry to the game. The Terminal (`apps/terminal`) exposes the one registry
 * its windows share as `sys.terminal.commands`; the game registers its commands there once. Only src/bridge/
 * touches the host object (Core Req 15.4), so this is the one place that reads `sys.terminal`.
 */
import { installStage1Commands } from '../game/stage1/commands/system';
import { installStage2Commands, type CommandEnv, type CommandRegistry } from '../game/stage2/commands';

/** The shared command registry, or null when the Terminal is not registered on this host. */
export function terminalRegistry(sys: Record<string, unknown>): CommandRegistry | null {
  const terminal = sys.terminal as { commands?: CommandRegistry } | undefined;
  const registry = terminal?.commands;
  return registry && typeof registry.register === 'function' && typeof registry.get === 'function' ? registry : null;
}

/** Give the Terminal a clock (story time). Returns false when the Terminal is not registered. */
export function setTerminalClock(sys: Record<string, unknown>, clock: () => number): boolean {
  const terminal = sys.terminal as { setClock?: (fn: () => number) => void } | undefined;
  if (!terminal || typeof terminal.setClock !== 'function') return false;
  terminal.setClock(clock);
  return true;
}

/** Register the Stage 2 commands. Returns a function that removes them, or null when there is no Terminal. */
export function installTerminalCommands(sys: Record<string, unknown>, env: CommandEnv): (() => void) | null {
  const registry = terminalRegistry(sys);
  if (!registry) return null;
  const offs = [installStage2Commands({ registry, env }), installStage1Commands({ registry, env })];
  return () => offs.reverse().forEach((off) => off());
}
