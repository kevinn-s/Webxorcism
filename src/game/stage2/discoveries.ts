/**
 * Discovery ids that are not part of the malware catalog. A discovery is a recorded fact that the player surfaced
 * something (stage2 Req 2.5); the catalog items carry their own ids (`task:NetInterfaceCheck`, `port:1337`, ...).
 *
 * STAND-INS: `wpKeysRotated` and `siteVerified` replace state the sim does not have yet (the WordPress config
 * keys, the web server). They are replaced in tasks 11c and 11d (decision 27); nothing records them today.
 * The database and credential facts are predicates over `sim.db` (increment 9), not discoveries.
 * `processesChecked`, `netstatClean` and `backupHashVerified` are recorded by Terminal commands (increment 9);
 * `diskSourceAdded` by the Forensic Viewer (increment 10).
 */
export const DISCOVERY = {
  /** Stage 1: a delete of the web folder was refused because the intruder's helper holds it (plot step 20). */
  folderHeld: 'haunt:folder-held',
  /** Stage 1: the database client listed the WordPress users, the posts, and the server accounts (plot steps 14 to 16). */
  dbUsers: 'db:wp-users',
  dbPosts: 'db:wp-posts',
  dbAccounts: 'db:mysql-accounts',
  /** `tasklist /svc` ran and showed no rogue process. */
  processesChecked: 'scan:processes',
  /** The Forensic Viewer loaded the server disk as a data source. */
  diskSourceAdded: 'source:local-disk-c',
  /** The hash of the backup archive matched the backup log. */
  backupHashVerified: 'hash:web_clean_12nov',
  wpKeysRotated: 'cred:wp-config-keys-rotated',
  /** `netstat -ano` ran with no unauthorized connection and only expected listening ports. */
  netstatClean: 'audit:netstat-clean',
  /** The Browser loaded the home page and the pages that failed on day one, and none failed. */
  siteVerified: 'web:verified',
} as const;
