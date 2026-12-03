import { describe, expect, it } from 'vitest';
import { MALWARE_REPLY_COUNT, STAGE1_TABLES, stage1Text } from '../../src/game/stage1/text';
import { replyId } from '../../src/game/stage1/commands/system';
import { seedStage1Sim } from '../../src/game/stage1/sim-seed';
import { makeHarness } from '../support/command-harness';

const WEB = '/var/www/html';
const setup = () => {
  const h = makeHarness({ stage1: true });
  h.fs.mkdir(`${WEB}/wp-content`, { parents: true });
  h.fs.writeFile(`${WEB}/index.php`, '<?php // site');
  return h;
};
const running = (h: ReturnType<typeof setup>, image: string) => h.sim().processes.some((p) => p.name === image);

describe('the Stage 1 baseline', () => {
  it('is a running normal boot with the intruder active and nothing broken', () => {
    const s = seedStage1Sim();
    expect(s.power).toBe('on');
    expect(s.bootMode).toBe('normal');
    for (const image of ['httpd.exe', 'apache_helper.exe', 'wdog.exe']) expect(s.processes.some((p) => p.name === image)).toBe(true);
    expect(s.damage).toEqual({ systemFiles: [], diskErrors: 0, bootSector: false, lockedDirs: [], ownedDirs: [] });
  });
});

describe('systemctl', () => {
  it('needs root to change a service, and says so the way systemd does', async () => {
    const h = setup();
    const out = await h.run('systemctl stop apache2');
    expect(out.exitCode).toBe(1);
    expect(out.stderr).toBe('Failed to stop apache2.service: Interactive authentication required.\n');
    expect(running(h, 'httpd.exe')).toBe(true);
  });

  it('sudo systemctl stop apache2 stops the web server and leaves the helper running', async () => {
    const h = setup();
    expect((await h.run('sudo systemctl stop apache2')).exitCode).toBe(0);
    expect(running(h, 'httpd.exe')).toBe(false);
    expect(running(h, 'apache_helper.exe')).toBe(true);
    expect((await h.run('systemctl status apache2')).stdout).toContain('inactive (dead)');
    expect((await h.run('sudo systemctl start apache2')).exitCode).toBe(0);
    expect((await h.run('systemctl status apache2.service')).stdout).toContain('active (running)');
    expect(running(h, 'httpd.exe')).toBe(true);
  });

  it('restart stops and starts, and units resolve by alias, with or without .service', async () => {
    const h = setup();
    const before = h.sim().processes.find((p) => p.name === 'mysqld.exe')?.pid;
    expect((await h.run('sudo systemctl restart mysql.service')).exitCode).toBe(0);
    expect(running(h, 'mysqld.exe')).toBe(true);
    expect(h.sim().processes.find((p) => p.name === 'mysqld.exe')?.pid).not.toBe(before);
    expect((await h.run('systemctl status Apache2')).exitCode).toBe(0);
  });

  it('an unknown unit and bad usage are reported', async () => {
    const h = setup();
    expect((await h.run('systemctl status nosuch')).stderr).toBe('Unit nosuch.service not found.\n');
    expect((await h.run('systemctl')).exitCode).toBe(1);
    expect((await h.run('systemctl explode apache2')).exitCode).toBe(1);
  });
});

describe('the web folder is held by the helper', () => {
  it('rm -rf fails with Operation not permitted even after the web server stops, and removes nothing', async () => {
    const h = setup();
    await h.run('sudo systemctl stop apache2');
    const out = await h.run(`rm -rf ${WEB}`);
    expect(out.exitCode).toBe(1);
    expect(out.stderr).toBe(`rm: cannot remove '${WEB}': Operation not permitted\n`);
    expect(h.fs.exists(`${WEB}/index.php`)).toBe(true);
  });

  it('rmdir gives the Sera-style wording, and a parent folder is held too', async () => {
    const h = setup();
    expect((await h.run('rmdir /s /q C:\\var\\www\\html')).stderr).toContain('being used by another process');
    expect((await h.run('rm -rf /var/www')).exitCode).toBe(1);
    expect(h.fs.exists(`${WEB}/index.php`)).toBe(true);
  });

  it('what is inside the folder can be removed: the plugin, the backdoor and the webshells (plot steps 10, 12, 18)', async () => {
    const h = setup();
    h.fs.mkdir(`${WEB}/wp-content/plugins/jsmol2wp`, { parents: true });
    h.fs.writeFile(`${WEB}/wp-content/plugins/jsmol2wp/jsmol.php`, '<?php');
    expect((await h.run(`rm -r ${WEB}/wp-content/plugins/jsmol2wp`)).exitCode).toBe(0);
    expect((await h.run('del C:\\var\\www\\html\\index.php')).exitCode).toBe(0);
    expect(h.fs.exists(`${WEB}/wp-content/plugins/jsmol2wp`)).toBe(false);
    expect((await h.run(`rm -rf ${WEB}`)).exitCode).toBe(1); // the folder itself still is held
  });

  it('other folders are not held', async () => {
    const h = setup();
    h.fs.mkdir('/tmp/x', { parents: true });
    expect((await h.run('rm -rf /tmp/x')).exitCode).toBe(0);
  });

  it('once the helper is gone the folder can be removed', async () => {
    const h = setup();
    h.step({ t: 'service/stop', name: 'ApacheHelperSvc' });
    expect(running(h, 'apache_helper.exe')).toBe(false);
    expect((await h.run(`rm -rf ${WEB}`)).exitCode).toBe(0);
    expect(h.fs.exists(WEB)).toBe(false);
  });
});

describe('pkill and kill', () => {
  it('sudo pkill -9 apache does not kill the helper: the malware answers, once recorded', async () => {
    const h = setup();
    await h.run('sudo systemctl stop apache2');
    const out = await h.run('sudo pkill -9 apache');
    expect(out.stdout).toBe(stage1Text('malware.reply.1') + '\n');
    expect(running(h, 'apache_helper.exe')).toBe(true);
    expect(h.discoveries()).toContain(replyId(1));
  });

  it('later attempts get the next reply, and the last one repeats', async () => {
    const h = setup();
    const seen: string[] = [];
    for (let i = 0; i < MALWARE_REPLY_COUNT + 2; i++) seen.push((await h.run('sudo pkill -9 apache')).stdout.trim());
    expect(seen.slice(0, MALWARE_REPLY_COUNT)).toEqual(Array.from({ length: MALWARE_REPLY_COUNT }, (_, i) => stage1Text(`malware.reply.${i + 1}`)));
    expect(new Set(seen.slice(MALWARE_REPLY_COUNT - 1)).size).toBe(1);
    expect(h.discoveries().filter((d) => d.startsWith('haunt:reply:'))).toHaveLength(MALWARE_REPLY_COUNT);
  });

  it('without sudo the kill is refused the ordinary way and nothing is said or recorded', async () => {
    const h = setup();
    const out = await h.run('pkill -9 apache');
    expect(out.exitCode).toBe(1);
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain('Operation not permitted');
    expect(h.discoveries()).toEqual([]);
  });

  it('kill by pid behaves the same, and an unknown pid is reported', async () => {
    const h = setup();
    const pid = h.sim().processes.find((p) => p.name === 'apache_helper.exe')!.pid;
    expect((await h.run(`sudo kill -9 ${pid}`)).stdout).toContain(stage1Text('malware.reply.1'));
    expect(running(h, 'apache_helper.exe')).toBe(true);
    expect((await h.run('kill 99999')).stderr).toContain('No such process');
  });

  it('a pattern that matches nothing exits 1 quietly; a user process can be killed', async () => {
    const h = setup();
    expect((await h.run('pkill nosuchthing')).exitCode).toBe(1);
    const op = h.sim().processes.find((p) => p.user === 'op')!;
    expect((await h.run(`kill ${op.pid}`)).exitCode).toBe(0);
    expect(h.sim().processes.some((p) => p.pid === op.pid)).toBe(false);
  });

  it('pkill matches the web server by its unit name too', async () => {
    const h = setup();
    const out = await h.run('pkill apache2');
    expect(out.stderr).toContain('Operation not permitted'); // root-owned: refused without sudo
    expect(running(h, 'httpd.exe')).toBe(true);
  });
});

describe('the Stage 1 text table', () => {
  it('numbers its replies from 1 without gaps, and every key renders', () => {
    for (let n = 1; n <= MALWARE_REPLY_COUNT; n++) expect(stage1Text(`malware.reply.${n}`).length).toBeGreaterThan(0);
    expect(MALWARE_REPLY_COUNT).toBeGreaterThanOrEqual(3);
    expect(() => stage1Text('nope')).toThrow();
  });

  it('uses no innerHTML-style markup in any string', () => {
    for (const [key, value] of Object.entries(STAGE1_TABLES.en!)) expect(value, key).not.toMatch(/<[a-z/]/i);
  });
});
