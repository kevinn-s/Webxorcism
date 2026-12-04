/**
 * What the external backup drive holds once it is connected (stage2 Phase 3): the dated backup set, one set for
 * the files and the database, and the log that carries the archive's fingerprints. The last good backup is the one
 * of 12 Nov, so it still has the vulnerable plugin and the original keys. Paths are Terminal paths (`/mnt/e/...`).
 */
import { md5, sha1 } from '../../../apps/forensics/core/hash.js';
import { buildArchive } from './archive';
import { PHASE_NAMES, wordpressRows, WP_COLUMNS } from './story';
import { BACKDOOR, WEBSHELL_RECENT, WEBSHELL_STOMPED, WEB_ROOT, webrootFixture } from '../stage1/webroot';

export const BACKUP_DIR = '/mnt/e/Backups';
export const archivePath = () => `${BACKUP_DIR}/${PHASE_NAMES.backupArchive}`;
export const logPath = () => `${BACKUP_DIR}/${PHASE_NAMES.backupLog}`;
export const dumpPath = () => `${BACKUP_DIR}/${PHASE_NAMES.cleanDump}`;

const bytesOf = (text: string) => new TextEncoder().encode(text);
const CLEAN_HELLO = '<?php\n/**\n * @package Hello_Dolly\n * Plugin Name: Hello Dolly\n * Version: 1.7.2\n */\nfunction hello_dolly() { echo "<p id=\\"dolly\\">Hello, Dolly</p>"; }\nadd_action( \'admin_notices\', \'hello_dolly\' );\n';

/** The web root of 12 Nov, relative to the web root: before the backdoor and the webshells. */
export function backupFiles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [path, content] of Object.entries(webrootFixture().files)) {
    if (path === WEBSHELL_RECENT || path === WEBSHELL_STOMPED) continue;
    out[path.slice(WEB_ROOT.length + 1)] = path === BACKDOOR ? CLEAN_HELLO : content;
  }
  return out;
}

const sqlValue = (v: string | number) => (typeof v === 'number' ? String(v) : `'${v.replaceAll("'", "''")}'`);
/** The clean dump: the tables as they were before the rogue admin and the edits. */
export function cleanDumpSql(): string {
  const rows = wordpressRows(true) as Record<string, Record<string, string | number>[]>;
  const lines = ['-- Sera WordPress dump, 2003-11-12 23:03:10 +0700', `-- Database: ${PHASE_NAMES.dbName}`, ''];
  for (const table of ['wp_users', 'wp_posts', 'wp_options'] as const) {
    const columns = (WP_COLUMNS as Record<string, readonly string[]>)[table]!;
    lines.push(`DROP TABLE IF EXISTS \`${table}\`;`);
    for (const row of rows[table]!) lines.push(`INSERT INTO \`${table}\` (${columns.join(', ')}) VALUES (${columns.map((c) => sqlValue(row[c]!)).join(', ')});`);
    lines.push('');
  }
  return lines.join('\n');
}

/** Every file of the set, by Terminal path. */
export function backupSet(): Record<string, string> {
  const archive = buildArchive(backupFiles());
  const dump = cleanDumpSql();
  const archiveBytes = bytesOf(archive);
  const log = [
    `2003-11-12 23:00:41 OK ${PHASE_NAMES.backupArchive} md5=${md5(archiveBytes)} sha1=${sha1(archiveBytes)}`,
    `2003-11-12 23:03:10 OK ${PHASE_NAMES.cleanDump}`,
    '2003-11-13 23:00:19 FAILED nightly job: the media in drive E: was not found',
    '',
  ].join('\n');
  return { [archivePath()]: archive, [dumpPath()]: dump, [logPath()]: log };
}
