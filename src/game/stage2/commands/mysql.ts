/**
 * A small `mysql` client over the sim's `db` slice. It runs the statements the cleanup needs and says so
 * plainly for anything else. It is not a SQL engine: each supported statement maps to one sim action.
 *
 * Supported: `DROP USER`, `ALTER USER ... IDENTIFIED BY`, `UPDATE wp_users SET user_pass=... WHERE user_login=...`,
 * `SELECT user,host FROM mysql.user`, `SELECT user_login FROM wp_users`, `SHOW DATABASES`, `FLUSH PRIVILEGES`
 * and `source FILE`.
 */
import { DISCOVERY } from '../discoveries';
import { PHASE_NAMES, WP_COLUMNS, WP_TABLES, wordpressRows } from '../story';
import { lower, posixOf, rejectFlag, volumeOf, type CommandCtx, type CommandDef, type CommandEnv } from './types';

/** Split on `;` outside quotes. */
function statements(sql: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (const ch of sql) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      cur += ch;
    } else if (ch === ';') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
}

const unquote = (s: string) => s.trim().replace(/^(['"`])(.*)\1$/, '$2');

/** `'user'@'host'` in any quoting. */
const ACCOUNT = String.raw`(['"\`]?)([^'"\`@\s]+)\1\s*@\s*(['"\`]?)([^'"\`\s]+)\3`;

function box(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const rule = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+';
  const line = (cells: readonly string[]) => '| ' + cells.map((c, i) => c.padEnd(widths[i]!)).join(' | ') + ' |';
  return [rule, line(headers), rule, ...rows.map(line), rule].join('\n') + '\n';
}

interface Session {
  user: string;
  db: string | undefined;
}

export function mysql(env: CommandEnv): CommandDef {
  const fail = (ctx: CommandCtx, code: string, state: string, message: string): number => {
    ctx.err(`ERROR ${code} (${state}) at line 1: ${message}\n`);
    return 1;
  };

  function run(ctx: CommandCtx, st: Session, stmt: string): number {
    const db = env.sim().db;
    const isRoot = st.user === 'root';
    const denied = (what: string) => fail(ctx, '1227', '42000', `Access denied; you need (at least one of) the ${what} privilege(s) for this operation`);

    let m: RegExpExecArray | null;
    if ((m = /^(?:source|\\\.)\s+(.+)$/i.exec(stmt))) {
      if (!st.db) return fail(ctx, '1046', '3D000', 'No database selected');
      const target = posixOf(ctx, unquote(m[1]!));
      const file = ctx.fs.readFile(target);
      if (!file.ok) {
        ctx.err(`ERROR: Failed to open file '${unquote(m[1]!)}', error: 2\n`);
        return 1;
      }
      const res = env.step({ t: 'db/import', file: volumeOf(target) ?? target });
      return res.ok ? 0 : fail(ctx, '1105', 'HY000', res.reason);
    }
    if ((m = new RegExp(`^drop user (?:if exists )?${ACCOUNT}$`, 'i').exec(stmt))) {
      if (!isRoot) return denied('CREATE USER');
      const res = env.step({ t: 'db/drop-user', user: m[2]!, host: m[4]! });
      return res.ok ? 0 : fail(ctx, '1396', 'HY000', res.reason);
    }
    if ((m = new RegExp(`^alter user (?:if exists )?${ACCOUNT} identified by (['"])(.*)\\5$`, 'i').exec(stmt))) {
      if (!isRoot) return denied('CREATE USER');
      if (!m[6]) return fail(ctx, '1396', 'HY000', 'A new password cannot be empty');
      const res = env.step({ t: 'db/set-password', user: m[2]!, host: m[4]! });
      return res.ok ? 0 : fail(ctx, '1396', 'HY000', res.reason);
    }
    if ((m = /^update (?:(\w+)\.)?wp_users set user_pass\s*=\s*(?:md5\(\s*(['"])(.*)\2\s*\)|(['"])(.*)\4)\s+where user_login\s*=\s*(['"])(.+)\6$/i.exec(stmt))) {
      const database = m[1] ?? st.db;
      if (!database) return fail(ctx, '1046', '3D000', 'No database selected');
      if (lower(database) !== PHASE_NAMES.dbName) return fail(ctx, '1049', '42000', `Unknown database '${database}'`);
      if (!isRoot && st.user !== PHASE_NAMES.dbSiteUser) return fail(ctx, '1142', '42000', `UPDATE command denied to user '${st.user}'@'localhost' for table 'wp_users'`);
      if (!(m[3] ?? m[5])) return fail(ctx, '1264', '22003', 'A new password cannot be empty');
      // An unknown login matches no row, which is not an error in SQL.
      env.step({ t: 'db/wp-password', login: m[7]! });
      return 0;
    }
    if (/^select user\s*,\s*host from mysql\.user$/i.test(stmt)) {
      if (!isRoot) return denied('SELECT');
      ctx.out(box(['user', 'host'], [...db.accounts].sort((a, b) => a.user.localeCompare(b.user) || a.host.localeCompare(b.host)).map((a) => [a.user, a.host])));
      env.discover(DISCOVERY.dbAccounts, 'terminal:mysql');
      return 0;
    }
    if (/^show tables$/i.test(stmt)) {
      if (!st.db) return fail(ctx, '1046', '3D000', 'No database selected');
      if (lower(st.db) !== PHASE_NAMES.dbName) return fail(ctx, '1044', '42000', `Access denied for user '${st.user}'@'localhost' to database '${st.db}'`);
      ctx.out(box([`Tables_in_${PHASE_NAMES.dbName}`], WP_TABLES.map((t: string) => [t])));
      return 0;
    }
    if ((m = /^select\s+(.+?)\s+from\s+(?:(\w+)\.)?(wp_\w+)(?:\s+where\s+(\w+)\s*(=|like)\s*(['"])(.*?)\6|\s+where\s+(\w+)\s*=\s*(\d+))?(?:\s+order by\s+(\w+)(?:\s+(asc|desc))?)?(?:\s+limit\s+(\d+))?$/i.exec(stmt))) {
      const database = m[2] ?? st.db;
      if (!database) return fail(ctx, '1046', '3D000', 'No database selected');
      if (lower(database) !== PHASE_NAMES.dbName) return fail(ctx, '1049', '42000', `Unknown database '${database}'`);
      const table = lower(m[3]!);
      const columns = (WP_COLUMNS as Record<string, readonly string[]>)[table];
      if (!columns) return fail(ctx, '1146', '42S02', `Table '${PHASE_NAMES.dbName}.${table}' doesn't exist`);
      const restored = db.imports.some((f) => lower(f.split(/[\\/]/).pop()!) === lower(PHASE_NAMES.cleanDump));
      let rows = (wordpressRows(restored) as Record<string, Record<string, string | number>[]>)[table]!;
      const wanted = m[1]!.trim() === '*' ? [...columns] : m[1]!.split(',').map((c) => c.trim().replace(/^`|`$/g, ''));
      const real = (c: string) => columns.find((x) => lower(x) === lower(c));
      const picked: string[] = [];
      for (const c of wanted) {
        const col = real(c);
        if (!col) return fail(ctx, '1054', '42S22', `Unknown column '${c}' in 'field list'`);
        picked.push(col);
      }
      const whereCol = m[4] ?? m[8];
      if (whereCol) {
        const col = real(whereCol);
        if (!col) return fail(ctx, '1054', '42S22', `Unknown column '${whereCol}' in 'where clause'`);
        const value = m[7] ?? m[9]!;
        if (lower(m[5] ?? '=') === 'like') {
          const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp('^' + escaped.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
          rows = rows.filter((r) => re.test(String(r[col])));
        } else rows = rows.filter((r) => String(r[col]).toLowerCase() === value.toLowerCase());
      }
      if (m[10]) {
        const col = real(m[10]);
        if (!col) return fail(ctx, '1054', '42S22', `Unknown column '${m[10]}' in 'order clause'`);
        const dir = lower(m[11] ?? 'asc') === 'desc' ? -1 : 1;
        rows = [...rows].sort((a, b) => (a[col]! < b[col]! ? -1 : a[col]! > b[col]! ? 1 : 0) * dir);
      }
      if (m[12]) rows = rows.slice(0, Number(m[12]));
      if (rows.length) ctx.out(box(picked, rows.map((r) => picked.map((c) => String(r[c])))));
      if (table === 'wp_users') env.discover(DISCOVERY.dbUsers, 'terminal:mysql');
      if (table === 'wp_posts') env.discover(DISCOVERY.dbPosts, 'terminal:mysql');
      return 0;
    }
    if (/^show databases$/i.test(stmt)) {
      ctx.out(box(['Database'], [['information_schema'], ['mysql'], [PHASE_NAMES.dbName]]));
      return 0;
    }
    if (/^flush privileges$/i.test(stmt)) return 0;
    return fail(ctx, '1064', '42000', `You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near '${stmt.slice(0, 24)}' at line 1`);
  }

  return {
    name: 'mysql',
    summary: 'run SQL against the database server',
    usage: 'mysql [database] [-u user] [-p] -e "statement"',
    run(ctx) {
      const st: Session = { user: 'root', db: undefined };
      let sql: string | undefined;
      const args = ctx.argv.slice(1);
      for (let i = 0; i < args.length; i++) {
        const a = args[i]!;
        if (a === '-e' || a === '--execute') sql = args[++i];
        else if (a.startsWith('--execute=')) sql = a.slice('--execute='.length);
        else if (a === '-u') st.user = args[++i] ?? '';
        else if (a.startsWith('-u') && a.length > 2) st.user = a.slice(2);
        else if (a.startsWith('-p')) continue; // the password is not checked; accounts carry no credentials to match
        else if (a.startsWith('-')) return rejectFlag(ctx, 'mysql', a);
        else if (st.db === undefined) st.db = a;
        else {
          ctx.err(`mysql: too many arguments: ${a}\n`);
          return 1;
        }
      }
      if (sql === undefined) {
        ctx.err('mysql: interactive mode is not available in this terminal. Use -e "statement".\n');
        return 1;
      }
      if (!env.sim().db.accounts.some((a) => a.user === st.user && a.host === 'localhost')) {
        ctx.err(`ERROR 1045 (28000): Access denied for user '${st.user}'@'localhost' (using password: NO)\n`);
        return 1;
      }
      const known = ['information_schema', 'mysql', PHASE_NAMES.dbName];
      if (st.db !== undefined && !known.includes(lower(st.db))) {
        ctx.err(`ERROR 1049 (42000): Unknown database '${st.db}'\n`);
        return 1;
      }
      for (const stmt of statements(sql)) {
        const code = run(ctx, st, stmt);
        if (code !== 0) return code;
      }
      return 0;
    },
  };
}
