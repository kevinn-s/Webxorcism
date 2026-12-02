/** `schtasks`, `sc`, `reg` and `net`: query and remove persistence items. Each removal is one sim action. */
import type { SimRegistryValue, SimState } from '../../../core/sim/model';
import { REGISTRY_ITEMS, ROGUE_ACCOUNT, SERVICES, TASKS } from '../story';
import { lower, rejectFlag, same, table, unknownFlag, type CommandCtx, type CommandDef, type CommandEnv } from './types';

const flagArg = (args: readonly string[], flag: string): string | undefined => {
  const i = args.findIndex((a) => lower(a) === flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (args: readonly string[], flag: string) => args.some((a) => lower(a) === flag);

const taskDiscovery = new Map((TASKS as readonly { name: string; discovery: string }[]).map((t) => [lower(t.name), t.discovery]));
const serviceDiscovery = new Map((SERVICES as readonly { name: string; discovery: string }[]).map((s) => [lower(s.name), s.discovery]));

const TRIGGER_TEXT: Record<string, (t: SimState['tasks'][number]) => string> = {
  startup: () => 'At system start up',
  logon: () => 'At logon time',
  timer: (t) => `Every ${t.everyMinutes ?? 0} minute(s)`,
  daily: (t) => `Daily at ${t.at ?? ''}`,
  weekly: (t) => `Weekly ${t.at ?? ''}`,
};

export function schtasks(env: CommandEnv): CommandDef {
  return {
    name: 'schtasks',
    summary: 'query or delete scheduled tasks',
    usage: 'schtasks /query [/v] | schtasks /delete /tn NAME /f',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('schtasks', args);
      if (bad) return rejectFlag(ctx, 'schtasks', bad);
      if (has(args, '/query')) {
        const tasks = env.sim().tasks;
        const verbose = has(args, '/v');
        if (!tasks.length) {
          ctx.out('INFO: There are no scheduled tasks present in the system.\n');
          return 0;
        }
        const headers = verbose ? ['TaskName', 'Schedule', 'Run As User', 'Last Result', 'Task To Run'] : ['TaskName', 'Schedule'];
        const rows = tasks.map((t) => {
          const when = (TRIGGER_TEXT[t.trigger] ?? (() => t.trigger))(t);
          return verbose ? [t.name, when, t.runAs, t.lastResult === 'failed' ? '1' : '0', t.command] : [t.name, when];
        });
        ctx.out('\n' + table(headers, rows));
        // The task's command line is only on screen in the verbose listing.
        if (verbose) for (const t of tasks) {
          const id = taskDiscovery.get(lower(t.name));
          if (id) env.discover(id, 'terminal:schtasks');
        }
        return 0;
      }
      if (has(args, '/delete')) {
        const name = flagArg(args, '/tn');
        if (!name) {
          ctx.err('ERROR: Invalid syntax. /tn is required.\n');
          return 1;
        }
        if (!has(args, '/f')) {
          ctx.err('ERROR: Confirmation is required. Use /f to delete the task without a prompt.\n');
          return 1;
        }
        const res = env.step({ t: 'task/delete', name });
        if (!res.ok) {
          ctx.err(`ERROR: ${res.reason}\n`);
          return 1;
        }
        ctx.out(`SUCCESS: The scheduled task "${name}" was successfully deleted.\n`);
        return 0;
      }
      ctx.err('ERROR: Invalid syntax. Use /query or /delete.\n');
      return 1;
    },
  };
}

const START_TEXT: Record<string, string> = { auto: 'AUTO_START', manual: 'DEMAND_START', disabled: 'DISABLED' };

export function sc(env: CommandEnv): CommandDef {
  return {
    name: 'sc',
    summary: 'query, stop or delete a service',
    usage: 'sc qc|query|stop|delete NAME',
    run(ctx) {
      const [verb, name] = ctx.argv.slice(1);
      const bad = unknownFlag('sc', ctx.argv.slice(1));
      if (bad) return rejectFlag(ctx, 'sc', bad);
      if (!verb || !['qc', 'query', 'stop', 'delete'].includes(lower(verb))) {
        ctx.err('DESCRIPTION:\n        SC is a command line program used for communicating with the Service Control Manager.\nUSAGE:\n        sc <command> <service name>\n');
        return 1;
      }
      if (!name) {
        ctx.err(`[SC] ${verb} needs a service name.\n`);
        return 1;
      }
      const svc = env.sim().services.find((s) => same(s.name, name));
      const missing = () => {
        ctx.err(`[SC] OpenService FAILED 1060:\n\nThe specified service does not exist as an installed service.\n`);
        return 1;
      };
      switch (lower(verb)) {
        case 'qc': {
          if (!svc) return missing();
          ctx.out(
            [
              `[SC] QueryServiceConfig SUCCESS`,
              ``,
              `SERVICE_NAME: ${svc.name}`,
              `        TYPE               : 10  WIN32_OWN_PROCESS`,
              `        START_TYPE         : ${START_TEXT[svc.startType] ?? svc.startType}`,
              `        ERROR_CONTROL      : 1   NORMAL`,
              `        BINARY_PATH_NAME   : ${svc.binPath}`,
              `        DISPLAY_NAME       : ${svc.displayName}`,
              `        SERVICE_START_NAME : ${svc.account}`,
              ``,
            ].join('\n'),
          );
          const id = serviceDiscovery.get(lower(svc.name));
          if (id) env.discover(id, 'terminal:sc');
          return 0;
        }
        case 'query':
          if (!svc) return missing();
          ctx.out(`\nSERVICE_NAME: ${svc.name}\nDISPLAY_NAME: ${svc.displayName}\n        STATE              : ${svc.running ? '4  RUNNING' : '1  STOPPED'}\n`);
          return 0;
        default: {
          const stop = lower(verb) === 'stop';
          if (!svc) return missing();
          const res = env.step({ t: stop ? 'service/stop' : 'service/delete', name: svc.name });
          if (!res.ok) {
            ctx.err(`[SC] ${stop ? 'ControlService' : 'DeleteService'} FAILED:\n\n${res.reason}\n`);
            return 1;
          }
          ctx.out(`[SC] ${stop ? 'ControlService' : 'DeleteService'} SUCCESS\n`);
          return 0;
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// reg

/** `HKEY_LOCAL_MACHINE\x`, `HKLM\x` or `hklm\x` as the sim's `HKLM\x`. Other hives are not modelled. */
function normalizeKey(input: string): string | null {
  const m = /^(HKEY_LOCAL_MACHINE|HKLM)(\\.*)?$/i.exec(input.trim().replace(/\\+$/, ''));
  return m ? `HKLM${m[2] ?? ''}` : null;
}
const longKey = (key: string) => key.replace(/^HKLM/, 'HKEY_LOCAL_MACHINE');

const dataText = (v: SimRegistryValue) => (Array.isArray(v.data) ? (v.data as readonly string[]).join('\\0') : String(v.data));

export function reg(env: CommandEnv): CommandDef {
  const run = (ctx: CommandCtx): number => {
    const [verb, rawKey, ...rest] = ctx.argv.slice(1);
    const bad = unknownFlag('reg', ctx.argv.slice(1));
    if (bad) return rejectFlag(ctx, 'reg', bad);
    const v = (verb ?? '').toLowerCase();
    if (v !== 'query' && v !== 'delete') {
      ctx.err('ERROR: Invalid syntax. Use reg query or reg delete.\n');
      return 1;
    }
    const key = rawKey ? normalizeKey(rawKey) : null;
    const notFound = () => {
      ctx.err('ERROR: The system was unable to find the specified registry key or value.\n');
      return 1;
    };
    if (!key) return rawKey ? notFound() : (ctx.err('ERROR: Invalid syntax. A key is required.\n'), 1);
    const registry = env.sim().registry;
    const valueName = flagArg(rest, '/v');

    if (v === 'query') {
      const keys = Object.keys(registry).filter((k) => same(k, key) || (has(rest, '/s') && lower(k).startsWith(lower(key) + '\\')));
      if (!keys.length) return notFound();
      const lines: string[] = [];
      const shown: { key: string; value: SimRegistryValue }[] = [];
      for (const k of keys) {
        const values = registry[k]!.filter((x) => valueName === undefined || same(x.name, valueName));
        if (valueName !== undefined && !values.length) continue;
        lines.push('', longKey(k));
        for (const x of values) {
          lines.push(`    ${x.name}    ${x.type}    ${dataText(x)}`);
          shown.push({ key: k, value: x });
        }
      }
      if (!shown.length) return notFound();
      ctx.out(lines.join('\n') + '\n\n');
      // A finding is recorded only for a value that is on screen: the right key, and (Boot Execute) the bad entry in its data.
      const { run: runItem, ifeo, bootExecute } = REGISTRY_ITEMS as Record<string, { key: string; name: string; discovery: string; entry?: string }>;
      for (const { key: k, value: x } of shown) {
        for (const item of [runItem!, ifeo!, bootExecute!]) {
          if (!same(k, item.key) || !same(x.name, item.name)) continue;
          if (item.entry && !(Array.isArray(x.data) && (x.data as readonly string[]).some((e) => same(e, item.entry!)))) continue;
          env.discover(item.discovery, 'terminal:reg');
        }
      }
      return 0;
    }

    // delete
    if (!has(rest, '/f')) {
      ctx.err('ERROR: Confirmation is required. Use /f to delete without a prompt.\n');
      return 1;
    }
    if (valueName === undefined) {
      ctx.err('ERROR: Access is denied. Deleting a whole key is not allowed here; name a value with /v.\n');
      return 1;
    }
    const entry = flagArg(rest, '/d');
    const real = Object.keys(registry).find((k) => same(k, key));
    if (!real) return notFound();
    const res = env.step(entry === undefined ? { t: 'reg/delete-value', key: real, name: valueName } : { t: 'reg/delete-entry', key: real, name: valueName, entry });
    if (!res.ok) {
      ctx.err(`ERROR: ${res.reason}\n`);
      return 1;
    }
    ctx.out('The operation completed successfully.\n');
    return 0;
  };
  return { name: 'reg', summary: 'query or delete registry values', usage: 'reg query KEY [/v NAME] [/s] | reg delete KEY /v NAME [/d ENTRY] /f', run };
}

// ---------------------------------------------------------------------------------------------------------
// net

export function net(env: CommandEnv): CommandDef {
  const groupsOf = (sim: SimState) => [...new Set(sim.accounts.flatMap((a) => a.groups))].sort((a, b) => a.localeCompare(b));
  return {
    name: 'net',
    summary: 'list or remove accounts (net user) and show groups (net localgroup)',
    usage: 'net user [NAME [/delete]] | net localgroup [GROUP]',
    run(ctx) {
      const [verb, ...rest] = ctx.argv.slice(1);
      const bad = unknownFlag('net', ctx.argv.slice(1));
      if (bad) return rejectFlag(ctx, 'net', bad);
      const sim = env.sim();
      const operands = rest.filter((a) => !a.startsWith('/'));
      const v = (verb ?? '').toLowerCase();
      if (v === 'user') {
        const name = operands[0];
        if (!name) {
          const names = sim.accounts.map((a) => a.name).sort((a, b) => a.localeCompare(b));
          ctx.out(`\nUser accounts for \\\\SERVER\n\n${'-'.repeat(60)}\n${names.join('\n')}\nThe command completed successfully.\n\n`);
          return 0;
        }
        if (has(rest, '/delete')) {
          const res = env.step({ t: 'account/delete', name });
          if (!res.ok) {
            ctx.err(`${res.reason}\n`);
            return 2;
          }
          ctx.out('The command completed successfully.\n\n');
          return 0;
        }
        const acc = sim.accounts.find((a) => same(a.name, name));
        if (!acc) {
          ctx.err('The user name could not be found.\n');
          return 2;
        }
        ctx.out(
          [
            `User name                    ${acc.name}`,
            `Full Name                    ${acc.fullName}`,
            `Account active               ${acc.disabled ? 'No' : 'Yes'}`,
            `Local Group Memberships      ${acc.groups.map((g) => `*${g}`).join('  ')}`,
            `The command completed successfully.`,
            ``,
          ].join('\n') + '\n',
        );
        if (same(acc.name, ROGUE_ACCOUNT.name)) env.discover(ROGUE_ACCOUNT.discovery, 'terminal:net');
        return 0;
      }
      if (v === 'localgroup') {
        const group = operands[0];
        if (!group) {
          ctx.out(`\nAliases for \\\\SERVER\n\n${'-'.repeat(60)}\n${groupsOf(sim).map((g) => `*${g}`).join('\n')}\nThe command completed successfully.\n\n`);
          return 0;
        }
        const real = groupsOf(sim).find((g) => same(g, group));
        if (!real) {
          ctx.err('The specified local group does not exist.\n');
          return 2;
        }
        const members = sim.accounts.filter((a) => a.groups.some((g) => same(g, real))).map((a) => a.name);
        ctx.out(`Alias name     ${real}\n\nMembers\n\n${'-'.repeat(60)}\n${members.join('\n')}\nThe command completed successfully.\n\n`);
        if (members.some((m) => same(m, ROGUE_ACCOUNT.name))) env.discover(ROGUE_ACCOUNT.discovery, 'terminal:net');
        return 0;
      }
      ctx.err('The syntax of this command is:\n\nNET USER [name [/DELETE]]\nNET LOCALGROUP [group]\n');
      return 1;
    },
  };
}
