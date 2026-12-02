/**
 * The Stage 2 Terminal command surface: the SeraOS-style system commands a game module registers in
 * increment 9 (Core Req 16, task 9). This is the contract. It is declared now so the tier 3 hints can name the
 * exact command line and a test can check each line parses and uses only flags the command will accept
 * (`tests/game/stage2-text.test.ts`). The behaviour (what each command does to the sim) is increment 9.
 *
 * `flags` lists every flag token the command accepts, in both `/x` and `-x` forms where relevant. Positional
 * verbs (`sc qc`, `reg query`, `net localgroup`) are operands, not flags, so they are not listed here.
 */
export interface Stage2CommandSpec {
  readonly name: string;
  readonly flags: readonly string[];
  /** One line, for the manifest and for `help` later. */
  readonly summary: string;
}

export const STAGE2_COMMANDS: readonly Stage2CommandSpec[] = [
  { name: 'tasklist', flags: ['/svc', '/fo', '/v'], summary: 'List running processes, with the service each hosts.' },
  { name: 'schtasks', flags: ['/query', '/v', '/delete', '/tn', '/f', '/create', '/tr', '/sc'], summary: 'Query or delete scheduled tasks.' },
  { name: 'sc', flags: ['/f'], summary: 'Query (qc) or delete a service.' },
  { name: 'reg', flags: ['/v', '/d', '/f', '/t', '/s'], summary: 'Query or delete registry values and entries.' },
  { name: 'net', flags: ['/delete', '/add'], summary: 'List or change accounts (net user) and groups (net localgroup).' },
  { name: 'attrib', flags: ['-r', '-s', '-h', '-a', '+r', '+s', '+h', '+a'], summary: 'Show or clear read-only, system and hidden file flags.' },
  { name: 'takeown', flags: ['/f', '/r', '/d'], summary: 'Take ownership of a file or directory tree.' },
  { name: 'icacls', flags: ['/reset', '/t', '/grant', '/remove'], summary: 'Show or reset access rights.' },
  { name: 'sfc', flags: ['/scannow', '/verifyonly'], summary: 'Check and repair protected system files.' },
  { name: 'chkdsk', flags: ['/f', '/r', '/x'], summary: 'Check a disk and fix errors.' },
  { name: 'bootrec', flags: ['/fixboot', '/fixmbr', '/rebuildbcd', '/scanos'], summary: 'Repair the boot record.' },
  { name: 'rmdir', flags: ['/s', '/q'], summary: 'Remove a directory tree.' },
  { name: 'netstat', flags: ['-a', '-n', '-o', '-ano', '-an', '-b', '-p'], summary: 'List connections and listening ports.' },
  { name: 'md5sum', flags: [], summary: 'Print the MD5 of a file.' },
  { name: 'sha1sum', flags: [], summary: 'Print the SHA-1 of a file.' },
  { name: 'unzip', flags: ['-d', '-o', '-l'], summary: 'Extract a zip archive.' },
  { name: 'mysql', flags: ['-e', '-u', '-p', '--import', '--execute'], summary: 'MySQL client: run SQL or import a dump.' },
  { name: 'cp', flags: ['-r', '-f'], summary: 'Copy files.' },
  { name: 'del', flags: ['/f', '/q', '/s'], summary: 'Delete files (SeraOS form of rm).' },
  { name: 'find', flags: ['-name', '-iname', '-mtime', '-size', '-type'], summary: 'Find files by name, time, size or type.' },
];

export const STAGE2_COMMAND_NAMES: ReadonlySet<string> = new Set(STAGE2_COMMANDS.map((c) => c.name));

export function stage2Command(name: string): Stage2CommandSpec | undefined {
  return STAGE2_COMMANDS.find((c) => c.name === name);
}
