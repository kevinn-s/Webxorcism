import { describe, expect, it } from 'vitest';
import { md5 } from '../../apps/forensics/core/hash.js';
import { parseArchive } from '../../src/game/stage2/archive';
import { archivePath, backupFiles, backupSet, dumpPath, logPath } from '../../src/game/stage2/backup-set';
import { logHashesFor } from '../../src/game/stage2/commands/data';
import { PHASE_NAMES } from '../../src/game/stage2/story';
import { configValue, secretsRotated } from '../../src/game/stage2/wp-config';
import { routeSite } from '../../src/game/stage1/website';
import { WEB_ROOT, webrootFixture } from '../../src/game/stage1/webroot';

const ORIGINAL = webrootFixture().files[`${WEB_ROOT}/wp-config.php`]!;
const rotate = (text: string, names: string[]) => names.reduce((t, n, i) => t.replace(new RegExp(`(define\\(\\s*'${n}',\\s*)'[^']*'`), `$1'fresh-${i}-${n.toLowerCase()}'`), text);
const ALL = ['DB_PASSWORD', 'AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT'];

describe('wp-config secrets (item rc-5)', () => {
  it('reads a define and the original file is not rotated', () => {
    expect(configValue(ORIGINAL, 'DB_NAME')).toBe(PHASE_NAMES.dbName);
    expect(secretsRotated(ORIGINAL, ORIGINAL)).toBe(false);
    expect(secretsRotated(null, ORIGINAL)).toBe(false);
  });
  it('needs all eight keys and the database password to change', () => {
    expect(secretsRotated(rotate(ORIGINAL, ALL), ORIGINAL)).toBe(true);
    for (const name of ALL) expect(secretsRotated(rotate(ORIGINAL, ALL.filter((n) => n !== name)), ORIGINAL), name).toBe(false);
  });
  it('does not accept a key that was emptied or removed, or one value used twice', () => {
    expect(secretsRotated(rotate(ORIGINAL, ALL).replace(/'fresh-1-auth_key'/, "''"), ORIGINAL)).toBe(false);
    expect(secretsRotated(rotate(ORIGINAL, ALL).replace(/^.*NONCE_SALT.*$/m, ''), ORIGINAL)).toBe(false);
    expect(secretsRotated(rotate(ORIGINAL, ALL).replace('fresh-2-secure_auth_key', 'fresh-1-auth_key'), ORIGINAL)).toBe(false);
  });
});

describe('the backup set on the external drive', () => {
  const set = backupSet();
  it('has the archive, the log and the dump in the backup folder', () => {
    expect(Object.keys(set).sort()).toEqual([archivePath(), dumpPath(), logPath()].sort());
  });
  it('holds the web root of 12 Nov: the plugin hole and the old keys, but no backdoor and no webshell', () => {
    const parsed = parseArchive(set[archivePath()]!);
    expect(parsed.ok).toBe(true);
    const files = Object.fromEntries((parsed as { entries: { path: string; content: string }[] }).entries.map((e) => [e.path, e.content]));
    expect(files['wp-config.php']).toBe(ORIGINAL);
    expect(Object.keys(files).some((p) => p.includes('jsmol2wp/jsmol.php'))).toBe(true);
    expect(Object.keys(files).some((p) => p.includes('tmp_up.php') || p.includes('avatar.jpg.php'))).toBe(false);
    expect(files['wp-content/plugins/hello.php']).not.toMatch(/base64_decode/);
    expect(Object.keys(backupFiles()).every((p) => !p.startsWith('/'))).toBe(true);
  });
  it('carries the hash of the archive in the log', () => {
    const hash = md5(new TextEncoder().encode(set[archivePath()]!));
    expect(logHashesFor(set[logPath()]!, PHASE_NAMES.backupArchive)).toContain(hash);
  });
  it('has a dump without the rogue admin or the injected page', () => {
    const sql = set[dumpPath()]!;
    expect(sql).toContain("'admin'");
    expect(sql).not.toContain('wp_support');
    expect(sql).not.toContain('MORE OF ME');
  });
});

describe('the site after the recovery', () => {
  const state = { cursed: true, stageOver: true, recovered: true };
  it('shows the normal main page and every page of the menu, and a 404 for anything else', () => {
    expect(routeSite('http://www.serasoft.local/', state)).toEqual({ kind: 'normal', page: 'index' });
    for (const page of ['about', 'services', 'gallery', 'blog', 'contact']) expect(routeSite(`http://www.serasoft.local/${page}.html`, state)).toEqual({ kind: 'normal', page });
    expect(routeSite('http://www.serasoft.local/careers.html', state)?.kind).toBe('not-found');
  });
  it('is unchanged before the recovery', () => {
    expect(routeSite('http://www.serasoft.local/about.html', { cursed: true, stageOver: true })?.kind).toBe('not-found');
    expect(routeSite('http://www.serasoft.local/', { cursed: true, stageOver: true })?.kind).toBe('cursed');
  });
});
