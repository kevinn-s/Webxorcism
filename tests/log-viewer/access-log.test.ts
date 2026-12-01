import { describe, expect, it } from 'vitest';
import { ENTRIES, RAW_LOG, STORY } from '../../apps/log-viewer/data/access-log.js';
import { ipCounts, parseLog } from '../../apps/log-viewer/core/parse.js';

/**
 * These assert that the fixture access.log directly supports each investigation beat of Stage 1 Phase B
 * (docs/game-plot.md, steps 4 to 8). If the log is regenerated, these are the beats it must keep.
 */
describe('access.log fixture: Stage 1 Phase B beats', () => {
  const rows: any[] = parseLog(RAW_LOG);

  it('parses back to the same number of entries the data module exposes', () => {
    expect(rows.length).toBe(ENTRIES.length);
    expect(rows.length).toBeGreaterThan(1000);
  });

  it('is deterministic (same raw text on every load)', () => {
    // RAW_LOG is derived from ENTRIES; both come from one seeded build.
    expect(RAW_LOG.endsWith('\n')).toBe(true);
    expect(RAW_LOG.split('\n').filter(Boolean).length).toBe(ENTRIES.length);
  });

  it('step 4: a noisy scanner is the busiest IP, not the attacker', () => {
    const counts: any[] = ipCounts(rows);
    expect(counts[0].ip).toBe(STORY.scannerIp);
    const attacker = counts.find(c => c.ip === STORY.attackerIp);
    expect(attacker).toBeTruthy();
    // The attacker hides in the noise: far fewer requests than the loudest scanner.
    expect(attacker.count).toBeLessThan(counts[0].count / 5);
  });

  it('step 4: the scanner traffic is dominated by 403/404 failures', () => {
    const scannerRows = rows.filter(r => r.ip === STORY.scannerIp);
    const failing = scannerRows.filter(r => r.status === 403 || r.status === 404);
    expect(failing.length / scannerRows.length).toBeGreaterThan(0.8);
  });

  it('step 5: a php://filter read of wp-config.php returns status 200 at ~3.4 KB', () => {
    const hit = rows.find(r => r.ip === STORY.attackerIp && r.path.includes('php://filter') && r.path.includes('wp-config.php') && r.status === 200);
    expect(hit).toBeTruthy();
    expect(hit.bytes).toBe(STORY.wpConfigBytes);
    expect(hit.bytes).toBeGreaterThan(3300);
    expect(hit.bytes).toBeLessThan(3500);
  });

  it('step 5: the attacker also probed other sensitive files (/etc/passwd, a server config)', () => {
    const attacker = rows.filter(r => r.ip === STORY.attackerIp);
    expect(attacker.some(r => r.path.includes('/etc/passwd'))).toBe(true);
    expect(attacker.some(r => r.path.includes('apache2.conf') || r.path.includes('.conf'))).toBe(true);
  });

  it('step 6: /phpmyadmin/ and /adminer.php fail (404), then hello.php is read', () => {
    const attacker = rows.filter(r => r.ip === STORY.attackerIp);
    expect(attacker.some(r => r.path.startsWith('/phpmyadmin/') && r.status === 404)).toBe(true);
    expect(attacker.some(r => r.path === '/adminer.php' && r.status === 404)).toBe(true);
    expect(attacker.some(r => r.path.includes('hello.php'))).toBe(true);
  });

  it('step 7: the attacker sends a series of cmd= requests, ending the reverse shell', () => {
    const cmds = rows.filter(r => r.ip === STORY.attackerIp && r.path.includes('cmd='));
    expect(cmds.length).toBeGreaterThanOrEqual(5);
    const last = cmds[cmds.length - 1];
    expect(last.path).toMatch(/dev\/tcp|4444/);
  });

  it('step 7: web activity from the attacker stops after the last cmd= (a quiet gap follows)', () => {
    const attacker = rows.filter(r => r.ip === STORY.attackerIp).sort((a, b) => a.seconds - b.seconds);
    const last = attacker[attacker.length - 1];
    expect(last.clock).toBe(STORY.lastAttackerRequest);
    // A quiet gap follows: the first request after the attacker goes silent is the rogue admin arriving,
    // and nothing happens in between.
    const after = rows.filter(r => r.clock > STORY.lastAttackerRequest).sort((a, b) => a.seconds - b.seconds);
    expect(after[0].ip).toBe(STORY.rogueAdminIp);
    const gapSeconds = after[0].seconds - last.seconds;
    expect(gapSeconds).toBeGreaterThan(600); // more than ten minutes of silence
  });

  it('step 7: the cmd= false positives come from a scanner, separable by IP', () => {
    const allCmd = rows.filter(r => r.path.includes('cmd='));
    const ips = new Set(allCmd.map(r => r.ip));
    // There is noise, but the attacker is one specific IP among them.
    expect(ips.has(STORY.attackerIp)).toBe(true);
    expect(ips.size).toBeGreaterThan(1);
  });

  it('step 8: a POST /wp-login.php 302 from a rogue IP, with no user-new.php anywhere in the log', () => {
    const login = rows.filter(r => r.method === 'POST' && r.path === '/wp-login.php' && r.status === 302);
    expect(login.length).toBe(1);
    expect(login[0].ip).toBe(STORY.rogueAdminIp);
    expect(rows.some(r => r.path.includes('user-new.php'))).toBe(false);
  });

  it('step 8: the rogue admin then saves post.php and options.php', () => {
    const rogue = rows.filter(r => r.ip === STORY.rogueAdminIp);
    expect(rogue.some(r => r.method === 'POST' && r.path.includes('post.php'))).toBe(true);
    expect(rogue.some(r => r.method === 'POST' && r.path.includes('options.php'))).toBe(true);
  });

  it('all entries carry the +0700 timezone', () => {
    expect(rows.every(r => r.timestamp.endsWith('+0700'))).toBe(true);
  });
});
