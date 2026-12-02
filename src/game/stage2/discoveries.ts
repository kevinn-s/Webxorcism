/**
 * Discovery ids that are not part of the malware catalog. A discovery is a recorded fact that the player surfaced
 * something (stage2 Req 2.5); the catalog items carry their own ids (`task:NetInterfaceCheck`, `port:1337`, ...).
 *
 * The Phase 4 ids stand in for the database and web slices, which come with their phase (increment 11c, 11d):
 * the game module records them when the matching command or provider succeeds.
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
