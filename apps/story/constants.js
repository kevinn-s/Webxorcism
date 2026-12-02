/**
 * Story constants shared by every app and by the game layer (Core Req 14.6). Each app's own `STORY` is a
 * view built from these, so a date, a name or an address is written once.
 */
import { at } from './time.js';

export const TIMEZONE = '+0700';
export const COMPUTER = 'SERASOFT-WEB01';
export const SITE = 'http://www.serasoft.local';

/** Attack window (game-plot.md): 21 Nov 2003, 02:10 to 03:10. */
export const ATTACK_WINDOW = Object.freeze({
  start: at('2003-11-21 02:10:00'),
  end: at('2003-11-21 03:10:00')
});
export const BREACH_CUTOFF = ATTACK_WINDOW.start;
export const BREACH_CUTOFF_LABEL = '21 Nov 2003 02:10 (+0700)';

/** The last clean backup is 9 days old. The salvage window is 13 to 21 Nov. */
export const LAST_BACKUP = '2003-11-12';
export const SALVAGE_WINDOW = Object.freeze({ start: at('2003-11-13 00:00:00'), end: at('2003-11-21 23:59:59') });

/** Stage 1 ends when the player pulls the plug (about 14:00, game-plot.md). The next start logs event 6008. */
export const POWER_PULL = at('2003-11-21 14:52:07');
export const FIRST_START_AFTER_PULL = at('2003-11-21 15:41:12');

export const EXAMINER = 'A. Reyes (IR analyst)';
export const BACKUP_DRIVE = 'E:';
export const RECOVERED_DIR = 'E:/Recovered';

/** Names the Phase 3 and Phase 4 objectives refer to. */
export const PHASE_NAMES = Object.freeze({
  /** The dated backup set and the SQL dump that comes with it (one set covers files and database). */
  backupArchive: 'web_clean_12nov.zip',
  cleanDump: 'db_clean.sql',
  /** Defanged copies in the Triage folder get this extension. */
  triageFolder: 'Triage',
  sampleExtension: '.malsample',
  /** The Stage 1 hole the backup still carries, and the config file that holds the keys. */
  vulnerablePlugin: 'jsmol2wp',
  wpConfig: 'wp-config.php',
  /** The database account only root could create (Stage 1 step 16). */
  rogueDbAccount: 'backup@%',
  /** What the Forensic Viewer's Add Data Source dialog calls the server disk. */
  localDiskLabel: 'Local Disk (C:) [Read-Only]',
  /** Where the web server and the file server keep their data (volume form). */
  webRoot: 'C:/var/www/html',
  pluginsDir: 'C:/var/www/html/wp-content/plugins',
  /** Where the player keeps the defanged samples (volume form). The player creates it. */
  triageDir: 'C:/Triage',
  /** The dated backup set on the external drive, and the log with its hashes (volume form). */
  backupDir: 'E:/Backups',
  backupLog: 'backup.log',
  /** The database the site uses, its own account, and the WordPress admin login (Stage 1 facts the backup restores). */
  dbName: 'wordpress',
  dbSiteUser: 'wpuser',
  wpAdminLogin: 'admin',
  /** The database account only root could create (Stage 1 step 16), as user and host. */
  rogueDbUser: 'backup',
  rogueDbHost: '%'
});

/** The hosts file (volume form). */
export const HOSTS_PATH = 'C:/WINDOWS/system32/drivers/etc/hosts';

/** Addresses and the Stage 1 web attack (apps/log-viewer/data/access-log.js tells that story). */
export const NETWORK = Object.freeze({
  serverIp: '192.168.1.20',
  attackerIp: '10.10.162.57',
  scannerIp: '10.10.87.141',
  rogueAdminIp: '10.10.201.9',
  /** The reverse shell the last `cmd=` request opens. */
  reverseShellPort: 4444,
  backdoorPort: 1337
});

/** The log viewer's `access.log` beats. */
export const WEB_ATTACK = Object.freeze({
  date: '21/Nov/2003',
  wpConfigBytes: 3412,
  lastAttackerRequest: '02:41:58',
  rogueLogin: '02:57:31'
});

/** The Security log's view of the same night. */
export const SECURITY_ATTACK = Object.freeze({
  firstFailure: at('2003-11-21 02:28:14'),
  logon: at('2003-11-21 02:29:31'),
  shellSpawn: at('2003-11-21 02:42:01')
});
