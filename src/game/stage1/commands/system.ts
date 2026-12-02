/**
 * Stage 1 Terminal commands: `systemctl`, `pkill` and `kill`. They change the sim only through `env.step`.
 *
 * The haunting hangs on one rule: the helper process (`apache_helper.exe`, root-owned) cannot be killed. When a
 * root user tries, the command prints the malware's reply from the text table instead, and records the discovery
 * `haunt:reply:N`. The first reply starts the climax (the runner listens for it).
 */
import type { SimProcess } from '../../../core/sim/model';
import { HELPER_IMAGE, WEB_IMAGE, WEB_SERVICE, WEB_UNIT } from '../../stage2/commands/sim-queries';
import { lower, same, type CommandCtx, type CommandDef, type CommandEnv, type CommandRegistry } from '../../stage2/commands/types';
import { MALWARE_REPLY_COUNT, stage1Text } from '../text';

export const replyId = (n: number) => `haunt:reply:${n}`;

type Elevated = CommandCtx & { elevated?: boolean };
const isRoot = (ctx: CommandCtx) => (ctx as Elevated).elevated === true;

// ---------------------------------------------------------------------------------------------------------
// Units

const UNIT_ALIASES: Readonly<Record<string, string>> = { [WEB_UNIT]: WEB_SERVICE, httpd: WEB_SERVICE, mysql: 'MySQL', mysqld: 'MySQL', mariadb: 'MySQL' };

/** `apache2`, `apache2.service` and `Apache2` are one service. */
export function serviceForUnit(env: CommandEnv, unit: string): { name: string; unit: string } | null {
  const base = lower(unit).replace(/\.service$/, '');
  const wanted = UNIT_ALIASES[base] ?? unit.replace(/\.service$/i, '');
  const svc = env.sim().services.find((s) => same(s.name, wanted));
  return svc ? { name: svc.name, unit: `${base}.service` } : null;
}

const VERBS = ['stop', 'start', 'restart', 'status'] as const;

function systemctl(env: CommandEnv): CommandDef {
  return {
    name: 'systemctl',
    summary: 'control services',
    usage: 'systemctl stop|start|restart|status UNIT',
    run(ctx) {
      const [verb, unitArg] = ctx.argv.slice(1);
      if (!verb || !(VERBS as readonly string[]).includes(verb) || !unitArg) {
        ctx.err('Usage: systemctl stop|start|restart|status UNIT\n');
        return 1;
      }
      const target = serviceForUnit(env, unitArg);
      if (!target) {
        ctx.err(stage1Text('systemctl.notFound', { unit: unitArg.includes('.') ? unitArg : `${unitArg}.service` }) + '\n');
        return 4;
      }
      const svc = env.sim().services.find((s) => s.name === target.name)!;
      if (verb === 'status') {
        ctx.out(
          [
            `● ${target.unit} - ${svc.displayName}`,
            `     Loaded: loaded (${svc.binPath}; ${svc.startType === 'auto' ? 'enabled' : 'disabled'})`,
            `     Active: ${svc.running ? 'active (running)' : 'inactive (dead)'}`,
            '',
          ].join('\n'),
        );
        return svc.running ? 0 : 3;
      }
      if (!isRoot(ctx)) {
        ctx.err(stage1Text('systemctl.denied', { verb, unit: target.unit }) + '\n');
        return 1;
      }
      for (const step of verb === 'restart' ? (['service/stop', 'service/start'] as const) : verb === 'stop' ? (['service/stop'] as const) : (['service/start'] as const)) {
        const res = env.step({ t: step, name: target.name });
        if (!res.ok) {
          ctx.err(`Failed to ${verb} ${target.unit}: ${res.reason}\n`);
          return 1;
        }
      }
      return 0;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// pkill and kill

/** The names a process answers to: its image without `.exe`, and `apache2` for the web server. */
function namesOf(p: SimProcess): string[] {
  const base = lower(p.name).replace(/\.exe$/, '');
  return lower(p.name) === WEB_IMAGE ? [base, WEB_UNIT] : [base];
}

/** `-9`, `-KILL`, `-SIGKILL`: a signal argument. */
const isSignal = (arg: string) => /^-(?:\d+|[A-Za-z]+)$/.test(arg);

/** Print the next malware reply and record it. The first one starts the climax. */
function reply(ctx: CommandCtx, env: CommandEnv): void {
  let n = 1;
  while (n < MALWARE_REPLY_COUNT && env.discovered(replyId(n))) n += 1;
  ctx.out(stage1Text(`malware.reply.${n}`) + '\n');
  env.discover(replyId(n), 'terminal:pkill');
}

function killTargets(ctx: CommandCtx, env: CommandEnv, targets: SimProcess[]): number {
  let code = 0;
  let replied = false;
  for (const p of targets) {
    if (p.name === HELPER_IMAGE && isRoot(ctx)) {
      if (!replied) reply(ctx, env);
      replied = true;
      continue;
    }
    const res = env.step({ t: 'proc/end', pid: p.pid, by: 'kill' });
    if (!res.ok) {
      ctx.err(stage1Text('pkill.denied', { pid: String(p.pid) }) + '\n');
      code = 1;
    }
  }
  return code;
}

function pkill(env: CommandEnv): CommandDef {
  return {
    name: 'pkill',
    summary: 'signal processes by name',
    usage: 'pkill [-signal] pattern',
    run(ctx) {
      const args = ctx.argv.slice(1).filter((a, i) => !(i === 0 && isSignal(a)));
      const pattern = args[0];
      if (!pattern) {
        ctx.err('Usage: pkill [-signal] pattern\n');
        return 2;
      }
      const wanted = lower(pattern);
      const matches = env.sim().processes.filter((p) => namesOf(p).some((n) => n.includes(wanted)));
      if (!matches.length) return 1;
      return killTargets(ctx, env, matches);
    },
  };
}

function kill(env: CommandEnv): CommandDef {
  return {
    name: 'kill',
    summary: 'signal processes by id',
    usage: 'kill [-signal] pid...',
    run(ctx) {
      const pids = ctx.argv.slice(1).filter((a, i) => !(i === 0 && isSignal(a)));
      if (!pids.length) {
        ctx.err('kill: usage: kill [-signal] pid...\n');
        return 2;
      }
      let code = 0;
      for (const raw of pids) {
        const pid = Number(raw);
        const proc = Number.isInteger(pid) ? env.sim().processes.find((p) => p.pid === pid) : undefined;
        if (!proc) {
          ctx.err(`kill: (${raw}) - No such process\n`);
          code = 1;
          continue;
        }
        if (killTargets(ctx, env, [proc]) !== 0) code = 1;
      }
      return code;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------

export function installStage1Commands(deps: { registry: CommandRegistry; env: CommandEnv }): () => void {
  const offs = [systemctl(deps.env), pkill(deps.env), kill(deps.env)].map((def) => deps.registry.register(def));
  return () => offs.reverse().forEach((off) => off());
}

