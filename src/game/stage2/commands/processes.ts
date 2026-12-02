/** `tasklist` and `netstat`: read-only views of the sim that record what the player has looked at. */
import { DISCOVERY } from '../discoveries';
import { isEradicated, isRogueProcess, netRows, servicesOf } from './sim-queries';
import { lower, rejectFlag, table, unknownFlag, type CommandDef, type CommandEnv } from './types';

export function processCommands(env: CommandEnv): CommandDef[] {
  const tasklist: CommandDef = {
    name: 'tasklist',
    summary: 'list running processes',
    usage: 'tasklist [/svc] [/v] [/fo table|csv]',
    run(ctx) {
      const args = ctx.argv.slice(1).map(lower);
      const bad = unknownFlag('tasklist', args);
      if (bad) return rejectFlag(ctx, 'tasklist', bad);
      let format = 'table';
      const at = args.indexOf('/fo');
      if (at >= 0) {
        format = args[at + 1] ?? '';
        if (format !== 'table' && format !== 'csv') {
          ctx.err('ERROR: Invalid argument/option - /fo needs table or csv.\n');
          return 1;
        }
      }
      const svc = args.includes('/svc');
      const verbose = args.includes('/v');
      const sim = env.sim();
      if (sim.power !== 'on') {
        ctx.err('ERROR: The machine is not running.\n');
        return 1;
      }
      const procs = [...sim.processes].sort((a, b) => a.pid - b.pid);
      const headers = svc ? ['Image Name', 'PID', 'Services'] : verbose ? ['Image Name', 'PID', 'Mem Usage', 'User Name'] : ['Image Name', 'PID', 'Mem Usage'];
      const rows = procs.map((p) => {
        const mem = `${p.memKb.toLocaleString('en-US')} K`;
        if (svc) return [p.name, String(p.pid), servicesOf(sim, p).join(',') || 'N/A'];
        return verbose ? [p.name, String(p.pid), mem, p.user] : [p.name, String(p.pid), mem];
      });
      if (format === 'csv') ctx.out([headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n') + '\n');
      else ctx.out('\n' + table(headers, rows));
      // `/svc` shows what each process hosts. Seeing a process list with nothing foreign in it is the finding.
      if (svc && !procs.some(isRogueProcess)) env.discover(DISCOVERY.processesChecked, 'terminal:tasklist');
      return 0;
    },
  };

  const netstat: CommandDef = {
    name: 'netstat',
    summary: 'list connections and listening ports',
    usage: 'netstat [-a] [-n] [-o]',
    run(ctx) {
      let all = false;
      let numeric = false;
      let owner = false;
      for (const tok of ctx.argv.slice(1)) {
        if (!/^-[a-z]+$/i.test(tok)) return rejectFlag(ctx, 'netstat', tok);
        for (const c of tok.slice(1).toLowerCase()) {
          if (c === 'a') all = true;
          else if (c === 'n') numeric = true;
          else if (c === 'o') owner = true;
          else return rejectFlag(ctx, 'netstat', tok);
        }
      }
      const sim = env.sim();
      const rows = netRows(sim).filter((r) => all || r.state !== 'LISTENING');
      // Without -n the wildcard address is shown by name.
      const name = (addr: string) => (numeric ? addr : addr.replace(/^0\.0\.0\.0/, 'SERVER'));
      const headers = ['Proto', 'Local Address', 'Foreign Address', 'State', ...(owner ? ['PID'] : [])];
      const out = rows.map((r) => [r.proto, name(r.local), name(r.foreign), r.state, ...(owner ? [String(r.pid)] : [])]);
      ctx.out('\nActive Connections\n\n' + table(headers, out));
      // A clean listing counts only once the intruder is really gone, not when it is merely not running (Safe Mode).
      if (!rows.some((r) => r.rogue) && isEradicated(sim)) env.discover(DISCOVERY.netstatClean, 'terminal:netstat');
      return 0;
    },
  };

  return [tasklist, netstat];
}
