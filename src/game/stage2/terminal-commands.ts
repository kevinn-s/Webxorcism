/**
 * The Stage 2 Terminal command surface: the SeraOS-style system commands the game registers (Core Req 16,
 * task 9; behaviour in `commands/`). This is the contract: the commands reject any flag-shaped token that is not
 * listed here (`unknownFlag`), and tests check that every tier 3 hint line parses, uses only listed flags, and
 * runs (`tests/game/stage2-text.test.ts`, `tests/game/stage2-commands.test.ts`).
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
  { name: 'schtasks', flags: ['/query', '/v', '/delete', '/tn', '/f'], summary: 'Query or delete scheduled tasks.' },
  { name: 'sc', flags: [], summary: 'Query (qc, query), stop or delete a service.' },
  { name: 'reg', flags: ['/v', '/d', '/f', '/s'], summary: 'Query or delete registry values and entries.' },
  { name: 'net', flags: ['/delete'], summary: 'List or change accounts (net user) and groups (net localgroup).' },
  { name: 'attrib', flags: ['-r', '-s', '-h', '-a', '+r', '+s', '+h', '+a'], summary: 'Show or clear read-only, system and hidden file flags.' },
  { name: 'takeown', flags: ['/f', '/r', '/d'], summary: 'Take ownership of a file or directory tree.' },
  { name: 'icacls', flags: ['/reset', '/t'], summary: 'Show or reset access rights.' },
  { name: 'sfc', flags: ['/scannow', '/verifyonly'], summary: 'Check and repair protected system files.' },
  { name: 'chkdsk', flags: ['/f', '/r', '/x'], summary: 'Check a disk and fix errors.' },
  { name: 'bootrec', flags: ['/fixboot', '/fixmbr', '/rebuildbcd', '/scanos'], summary: 'Repair the boot record.' },
  { name: 'rmdir', flags: ['/s', '/q'], summary: 'Remove a directory tree.' },
  { name: 'netstat', flags: ['-a', '-n', '-o', '-ano', '-an'], summary: 'List connections and listening ports.' },
  { name: 'md5sum', flags: [], summary: 'Print the MD5 of a file.' },
  { name: 'sha1sum', flags: [], summary: 'Print the SHA-1 of a file.' },
  { name: 'unzip', flags: ['-d', '-o', '-l'], summary: 'Extract a zip archive.' },
  { name: 'mysql', flags: ['-e', '-u', '-p', '--execute'], summary: 'MySQL client: run SQL or import a dump.' },
  { name: 'cp', flags: [], summary: 'Copy files.' },
  { name: 'del', flags: ['/f', '/q'], summary: 'Delete files (SeraOS form of rm).' },
  { name: 'find', flags: ['-name', '-iname', '-mtime', '-type'], summary: 'Find files by name, time, size or type.' },
];

export const STAGE2_COMMAND_NAMES: ReadonlySet<string> = new Set(STAGE2_COMMANDS.map((c) => c.name));

export function stage2Command(name: string): Stage2CommandSpec | undefined {
  return STAGE2_COMMANDS.find((c) => c.name === name);
}
