/**
 * Discovery ids that are not part of the malware catalog. A discovery is a recorded fact that the player surfaced
 * something (stage2 Req 2.5); the catalog items carry their own ids (`task:NetInterfaceCheck`, `port:1337`, ...).
 *
 * STAND-INS: `dbCleanImported`, `dbBackupUserDropped`, the three `*PasswordRotated` ids, `wpKeysRotated`,
 * `netstatClean` and `siteVerified` replace state the sim does not have yet (database, credentials, connections,
 * web server). They are replaced by predicates over those slices in tasks 11c and 11d (decision 27); nothing records
 * them today. `processesChecked`, `diskSourceAdded` and `backupHashVerified` are real facts that a command or an app
 * will record (increments 9 and 10).
 */
export const DISCOVERY = {
  /** `tasklist /svc` ran and showed no rogue process. */
  processesChecked: 'scan:processes',
  /** The Forensic Viewer loaded the server disk as a data source. */
  diskSourceAdded: 'source:local-disk-c',
  /** The hash of the backup archive matched the backup log. */
  backupHashVerified: 'hash:web_clean_12nov',
  dbCleanImported: 'db:clean-imported',
  dbBackupUserDropped: 'db:backup-user-dropped',
  dbRootPasswordRotated: 'cred:db-root-rotated',
  dbSitePasswordRotated: 'cred:db-site-rotated',
  wpAdminPasswordRotated: 'cred:wp-admin-rotated',
  wpKeysRotated: 'cred:wp-config-keys-rotated',
  /** `netstat -ano` ran with no unauthorized connection and only expected listening ports. */
  netstatClean: 'audit:netstat-clean',
  /** The Browser loaded the home page and the pages that failed on day one, and none failed. */
  siteVerified: 'web:verified',
} as const;
