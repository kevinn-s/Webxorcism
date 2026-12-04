import { describe, expect, it } from 'vitest';
import { buildArchive, parseArchive, safeEntryPath } from '../../src/game/stage2/archive';
import { INSTALLED_NAMES } from '../../src/game/stage2/commands';
import { findProcess, isEradicated, netRows, resolveProcessName } from '../../src/game/stage2/commands/sim-queries';
import { logHashesFor } from '../../src/game/stage2/commands/data';
import { DISCOVERY } from '../../src/game/stage2/discoveries';
import { STAGE2_COMMANDS } from '../../src/game/stage2/terminal-commands';
import { BACKDOOR_RULES, PHASE_NAMES, POISONED_HOSTS, REGISTRY_ITEMS, ROGUE_ACCOUNT, SERVICES, TASKS } from '../../src/game/stage2/story';
import { md5, sha1 } from '../../apps/forensics/core/hash.js';
import { planBark } from '../../src/core/barks';
import { BARK_INDEX, EXPECTED_PINS, barkEventForSim } from '../../src/game/stage2/bark-runtime';
import { ALL_ITEMS } from '../../src/game/stage2/objectives';
import { formatText } from '../../src/game/stage2/text';
import en from '../../src/game/stage2/text/en.json';
import { textKey } from '../../src/game/stage2/text/keys';
import { stage2Params } from '../../src/game/stage2/text/params';
import { NORMAL_BOOT, SAFE_BOOT, makeHarness } from '../support/command-harness';

const STAGER = 'C:\\SERA\\Temp\\upd_check.bat';
const PAYLOAD = 'C:\\SERA\\Temp\\msupd32.exe';
const WDOG = 'C:\\SERA\\Temp\\wdog.exe';
const HELPER = 'C:\\SERA\\system32\\apache_helper.exe';
const bytes = (s: string) => new TextEncoder().encode(s);

describe('one web process, two names (decision 31)', () => {
  it('apache2 and httpd.exe resolve to the same pid, and tasklist shows it', async () => {
    const h = makeHarness({ sim: NORMAL_BOOT });
    const web = findProcess(h.sim(), 'httpd.exe');
    expect(web).toBeDefined();
    expect(findProcess(h.sim(), 'apache2')?.pid).toBe(web!.pid);
    expect(resolveProcessName('Apache2')).toBe('httpd.exe');
    const out = (await h.run('tasklist')).stdout;
    expect(out).toMatch(new RegExp(`httpd\\.exe\\s+${web!.pid}\\b`));
    expect((await h.run('tasklist /svc')).stdout).toMatch(new RegExp(`httpd\\.exe\\s+${web!.pid}\\s+Apache2`));
  });
});

describe('tasklist', () => {
  it('/svc in Safe Mode records the finding; with the intruder running it does not', async () => {
    const safe = makeHarness({ sim: SAFE_BOOT });
    expect((await safe.run('tasklist /svc')).exitCode).toBe(0);
    expect(safe.discoveries()).toContain(DISCOVERY.processesChecked);

    const normal = makeHarness({ sim: NORMAL_BOOT });
    expect((await normal.run('tasklist /svc')).stdout).toContain('wdog.exe');
    expect(normal.discoveries()).not.toContain(DISCOVERY.processesChecked);
  });

  it('without /svc nothing is recorded, and the machine must be on', async () => {
    const safe = makeHarness({ sim: SAFE_BOOT });
    await safe.run('tasklist');
    expect(safe.discoveries()).toEqual([]);
    expect((await makeHarness().run('tasklist')).exitCode).toBe(1);
  });
});

describe('schtasks, sc, reg, net', () => {
  it('schtasks /query /v records the three tasks; a plain query does not', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    await h.run('schtasks /query');
    expect(h.discoveries()).toEqual([]);
    await h.run('schtasks /query /v');
    for (const t of TASKS as readonly { discovery: string }[]) expect(h.discoveries()).toContain(t.discovery);
  });

  it('schtasks /delete needs /f and removes the task from the sim', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const name = (TASKS as readonly { name: string }[])[0]!.name;
    expect((await h.run(`schtasks /delete /tn ${name}`)).exitCode).toBe(1);
    expect(h.sim().tasks.some((t) => t.name === name)).toBe(true);
    expect((await h.run(`schtasks /delete /tn ${name} /f`)).exitCode).toBe(0);
    expect(h.sim().tasks.some((t) => t.name === name)).toBe(false);
    expect((await h.run(`schtasks /delete /tn ${name} /f`)).exitCode).toBe(1);
  });

  it('sc qc records each service; sc delete removes it', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const names = (SERVICES as readonly { name: string; discovery: string }[]);
    const out = await h.run(`sc qc ${names[0]!.name}`);
    expect(out.stdout).toContain('BINARY_PATH_NAME   : C:\\SERA\\system32\\apache_helper.exe');
    expect(h.discoveries()).toEqual([names[0]!.discovery]);
    await h.run(`sc qc ${names[1]!.name}`);
    expect(h.discoveries()).toContain(names[1]!.discovery);
    expect((await h.run('sc qc Apache2')).exitCode).toBe(0);
    expect((await h.run('sc qc Nope')).stderr).toContain('1060');
    expect((await h.run(`sc delete ${names[0]!.name}`)).exitCode).toBe(0);
    expect(h.sim().services.some((s) => s.name === names[0]!.name)).toBe(false);
  });

  it('reg query records an item only when it is listed; both key spellings work', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const { run, ifeo, bootExecute } = REGISTRY_ITEMS as Record<string, { key: string; name: string; discovery: string }>;
    await h.run(`reg query "${run!.key}" /v SeraAV`);
    expect(h.discoveries()).toEqual([]);
    await h.run(`reg query "${run!.key.replace('HKLM', 'HKEY_LOCAL_MACHINE')}" /v ${run!.name}`);
    expect(h.discoveries()).toEqual([run!.discovery]);
    await h.run(`reg query "${ifeo!.key}"`);
    await h.run(`reg query "${bootExecute!.key}" /v BootExecute`);
    expect(h.discoveries().sort()).toEqual([run!.discovery, ifeo!.discovery, bootExecute!.discovery].sort());
    expect((await h.run('reg query "HKLM\\SOFTWARE\\Nope"')).exitCode).toBe(1);
  });

  it('reg query does not record Boot Execute once the entry is gone', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const b = (REGISTRY_ITEMS as Record<string, { key: string; name: string; entry?: string; discovery: string }>).bootExecute!;
    h.step({ t: 'reg/delete-entry', key: b.key, name: b.name, entry: b.entry! });
    await h.run(`reg query "${b.key}" /v BootExecute`);
    expect(h.discoveries()).toEqual([]);
  });

  it('reg delete needs /f, /v, and removes a value or a Boot Execute entry', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const { run, bootExecute } = REGISTRY_ITEMS as Record<string, { key: string; name: string; entry?: string }>;
    expect((await h.run(`reg delete "${run!.key}" /v ${run!.name}`)).exitCode).toBe(1);
    expect((await h.run(`reg delete "${run!.key}" /f`)).exitCode).toBe(1);
    expect((await h.run(`reg delete "${run!.key}" /v ${run!.name} /f`)).exitCode).toBe(0);
    expect(h.sim().registry[run!.key]!.some((v) => v.name === run!.name)).toBe(false);
    expect((await h.run(`reg delete "${bootExecute!.key}" /v BootExecute /d "${bootExecute!.entry}" /f`)).exitCode).toBe(0);
    const left = h.sim().registry[bootExecute!.key]!.find((v) => v.name === 'BootExecute')!.data as readonly string[];
    expect(left).toEqual(['autocheck autochk *']);
  });

  it('net localgroup administrators and net user record the rogue account; /delete removes it', async () => {
    const a = makeHarness({ sim: SAFE_BOOT });
    expect((await a.run('net localgroup administrators')).stdout).toContain(ROGUE_ACCOUNT.name);
    expect(a.discoveries()).toEqual([ROGUE_ACCOUNT.discovery]);
    const b = makeHarness({ sim: SAFE_BOOT });
    await b.run('net localgroup users');
    expect(b.discoveries()).toEqual([]);
    await b.run(`net user ${ROGUE_ACCOUNT.name}`);
    expect(b.discoveries()).toEqual([ROGUE_ACCOUNT.discovery]);
    expect((await b.run(`net user ${ROGUE_ACCOUNT.name} /delete`)).exitCode).toBe(0);
    expect(b.sim().accounts.some((x) => x.name === ROGUE_ACCOUNT.name)).toBe(false);
    expect((await b.run('net user Administrator /delete')).exitCode).toBe(2);
  });
});

describe('protected files and the evidence rule', () => {
  it('del of the stager is refused until a defanged copy is in Triage; the file stays', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const refused = await h.run(`del "${STAGER}"`);
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain('Access is denied');
    expect(h.fs.exists('/SERA/Temp/upd_check.bat')).toBe(true);
    expect(h.denied.map((d) => d.code)).toContain('evidence-not-kept');
  });

  it('cp into Triage then mv to .malsample keeps the sample, then del works', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run(`cp "${STAGER}" "C:\\Triage"`)).exitCode).toBe(0);
    expect(h.sim().binaries.find((b) => b.role === 'stager')!.sampleKept).toBe(false); // the copy can still run
    expect((await h.run('mv "C:\\Triage\\upd_check.bat" "C:\\Triage\\upd_check.bat.malsample"')).exitCode).toBe(0);
    expect(h.sim().binaries.find((b) => b.role === 'stager')!.sampleKept).toBe(true);
    expect((await h.run(`del "${STAGER}"`)).exitCode).toBe(0);
    expect(h.fs.exists('/SERA/Temp/upd_check.bat')).toBe(false);
    expect(h.sim().binaries.find((b) => b.role === 'stager')!.present).toBe(false);
    expect(h.fs.exists('/Triage/upd_check.bat.malsample')).toBe(true);
  });

  it('a sample made outside the Terminal counts at the next removal', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const body = h.fs.readFile('/SERA/Temp/msupd32.exe');
    h.fs.writeFile('/Triage/msupd32.exe.malsample', body.ok ? body.value : 'x');
    expect((await h.run(`rm "${PAYLOAD}"`)).exitCode).toBe(0);
    expect(h.sim().binaries.find((b) => b.role === 'payload')!.present).toBe(false);
  });

  it('an empty file named like a sample does not count', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/Triage/upd_check.bat.malsample', '');
    expect((await h.run(`del "${STAGER}"`)).exitCode).toBe(1);
  });

  it('dropped binaries are read-only and system: del and rm are refused until attrib clears the flags', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run(`del /f "${WDOG}"`)).exitCode).toBe(1);
    expect((await h.run(`rm "${HELPER}"`)).exitCode).toBe(1);
    expect(h.denied.map((d) => d.code)).toContain('protected-attrs');
    expect(h.fs.exists('/SERA/Temp/wdog.exe')).toBe(true);
    expect((await h.run(`attrib "${WDOG}"`)).stdout).toMatch(/RSH\s+C:\\SERA\\Temp\\wdog\.exe/);
    expect((await h.run(`attrib -r -s -h "${WDOG}"`)).exitCode).toBe(0);
    expect((await h.run(`attrib "${WDOG}"`)).stdout).not.toMatch(/[RSH]\s+C:\\/);
    expect((await h.run(`del "${WDOG}"`)).exitCode).toBe(0);
    expect(h.fs.exists('/SERA/Temp/wdog.exe')).toBe(false);
    expect(h.sim().binaries.find((b) => b.path.endsWith('wdog.exe'))!.present).toBe(false);
  });

  it('rmdir on a tree that holds a protected binary is refused whole', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('rmdir /s /q C:\\SERA\\Temp')).exitCode).toBe(1);
    expect(h.fs.exists('/SERA/Temp/upd_check.bat')).toBe(true);
    expect(h.sim().binaries.every((b) => b.present)).toBe(true);
  });

  it('del needs a file, rmdir needs /q with /s, and an unknown switch is named', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('del C:\\nope.txt')).stderr).toContain('Could not find');
    expect((await h.run('del /zzz x')).stderr).toContain('invalid switch: /zzz');
    h.fs.mkdir('/data/x', { parents: true });
    expect((await h.run('rmdir /s C:\\data')).exitCode).toBe(1);
    expect((await h.run('rmdir C:\\data')).stderr).toContain('not empty');
    expect((await h.run('rmdir /s /q C:\\data')).exitCode).toBe(0);
    expect(h.fs.exists('/data')).toBe(false);
  });

  it('plain read-only files need del /f', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/home/op/ro.txt', 'x');
    h.fs.setReadOnly('/home/op/ro.txt', true);
    expect((await h.run('del ro.txt')).exitCode).toBe(1);
    expect((await h.run('del /f ro.txt')).exitCode).toBe(0);
    expect(h.fs.exists('/home/op/ro.txt')).toBe(false);
  });
});

describe('locked directories', () => {
  const web = 'C:\\var\\www\\html';
  const setup = () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.mkdir('/var/www/html/wp-content', { parents: true });
    h.fs.writeFile('/var/www/html/index.php', '<?php // infected');
    return h;
  };

  it('takeown then icacls unlock the directory; only then can it be removed', async () => {
    const h = setup();
    expect((await h.run(`rmdir /s /q ${web}`)).stderr).toContain('Access is denied');
    expect((await h.run(`icacls ${web} /reset /t`)).exitCode).toBe(1); // ownership first
    expect(h.sim().damage.lockedDirs).toContain('C:/var/www/html');
    expect((await h.run(`takeown /f ${web} /r`)).stdout).toContain('SUCCESS');
    expect(h.sim().damage.ownedDirs).toEqual(['C:/var/www/html']);
    expect((await h.run(`rmdir /s /q ${web}`)).exitCode).toBe(1); // owner, still locked
    expect((await h.run(`icacls ${web} /reset /t`)).exitCode).toBe(0);
    expect(h.sim().damage.lockedDirs).toEqual(['C:/srv/fileserver']);
    expect((await h.run(`rmdir /s /q ${web}`)).exitCode).toBe(0);
    expect(h.fs.exists('/var/www/html')).toBe(false);
  });

  it('takeown /r on a parent covers the locked directories under it; without /r it does not', async () => {
    const h = setup();
    await h.run('takeown /f C:\\var');
    expect(h.sim().damage.ownedDirs).toEqual([]);
    await h.run('takeown /f C:\\var /r');
    expect(h.sim().damage.ownedDirs).toEqual(['C:/var/www/html']);
    expect((await h.run('takeown /f C:\\nope')).exitCode).toBe(1);
  });

  it('files under a locked directory cannot be deleted, and unzip cannot extract into it', async () => {
    const h = setup();
    expect((await h.run(`del ${web}\\index.php`)).exitCode).toBe(1);
    expect((await h.run('rm /var/www/html/index.php')).exitCode).toBe(1);
    h.fs.writeFile('/mnt/e/a.zip', buildArchive({ 'x.txt': 'x' }));
    expect((await h.run(`unzip E:\\a.zip -d ${web}`)).exitCode).toBe(3);
  });
});

describe('repair commands', () => {
  it('sfc, chkdsk and bootrec fix the sim; the first repair destroys the Shadow Copy (game-plot 2.4)', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('sfc')).exitCode).toBe(1);
    expect((await h.run('sfc /verifyonly')).exitCode).toBe(1);
    expect(h.sim().damage.systemFiles.length).toBeGreaterThan(0);
    expect(h.sim().shadowCopies).toHaveLength(1);
    expect((await h.run('sfc /scannow')).stdout).toContain('successfully repaired');
    expect(h.sim().damage.systemFiles).toEqual([]);
    expect(h.sim().shadowCopies).toEqual([]);
    expect((await h.run('chkdsk C:')).exitCode).toBe(1); // read-only mode: reports, fixes nothing
    expect(h.sim().damage.diskErrors).toBeGreaterThan(0);
    expect((await h.run('chkdsk C: /f')).exitCode).toBe(0);
    expect(h.sim().damage.diskErrors).toBe(0);
    expect(h.sim().damage.bootSector).toBe(true);
    expect((await h.run('bootrec /scanos')).exitCode).toBe(0);
    expect(h.sim().damage.bootSector).toBe(true);
    expect((await h.run('bootrec /fixboot')).exitCode).toBe(0);
    expect(h.sim().damage.bootSector).toBe(false);
    expect((await h.run('sfc /scannow')).stdout).toContain('did not find any integrity violations');
  });
});

describe('netstat', () => {
  const eradicate = (h: ReturnType<typeof makeHarness>) => {
    for (const b of h.sim().binaries) h.step({ t: 'sample/keep', path: b.path });
    for (const b of h.sim().binaries) h.step({ t: 'binary/attrib', path: b.path, readonly: false, system: false });
    for (const b of h.sim().binaries) h.step({ t: 'binary/delete', path: b.path });
    for (const t of TASKS as readonly { name: string }[]) h.step({ t: 'task/delete', name: t.name });
    for (const s of SERVICES as readonly { name: string }[]) h.step({ t: 'service/delete', name: s.name });
    const { run, ifeo, bootExecute } = REGISTRY_ITEMS as Record<string, { key: string; name: string; entry?: string }>;
    h.step({ t: 'reg/delete-value', key: run!.key, name: run!.name });
    h.step({ t: 'reg/delete-value', key: ifeo!.key, name: ifeo!.name });
    h.step({ t: 'reg/delete-entry', key: bootExecute!.key, name: bootExecute!.name, entry: bootExecute!.entry! });
    h.step({ t: 'account/delete', name: ROGUE_ACCOUNT.name });
    for (const r of BACKDOOR_RULES as readonly { id: string }[]) h.step({ t: 'fw/delete-rule', id: r.id });
  };

  it('shows nothing listening in Safe Mode, and the backdoor in a normal boot', async () => {
    expect(netRows(makeHarness({ sim: SAFE_BOOT }).sim())).toEqual([]);
    const h = makeHarness({ sim: NORMAL_BOOT });
    const out = (await h.run('netstat -ano')).stdout;
    expect(out).toMatch(/0\.0\.0\.0:1337\s+0\.0\.0\.0:0\s+LISTENING\s+\d+/);
    expect(out).toContain('0.0.0.0:80');
    expect(out).toMatch(/ESTABLISHED\s+\d+/);
    expect(out).toContain('10.10.162.57:4444');
    expect(h.discoveries()).toEqual([]);
  });

  it('records a clean audit only when the intruder is gone', async () => {
    const early = makeHarness({ sim: SAFE_BOOT });
    await early.run('netstat -ano');
    expect(early.discoveries()).toEqual([]); // nothing runs in Safe Mode, but the intruder is still installed
    expect(isEradicated(early.sim())).toBe(false);

    const h = makeHarness({ sim: SAFE_BOOT });
    eradicate(h);
    expect(isEradicated(h.sim())).toBe(true);
    await h.run('netstat -ano');
    expect(h.discoveries()).toEqual([DISCOVERY.netstatClean]);
  });

  it('a normal boot after cleanup is clean, and a bad flag is named', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    eradicate(h);
    h.step({ t: 'power/off' });
    h.step({ t: 'power/on' });
    h.step({ t: 'boot', mode: 'normal' });
    const out = (await h.run('netstat -ano')).stdout;
    expect(out).toContain('0.0.0.0:3306');
    expect(out).not.toContain('1337');
    expect(h.discoveries()).toEqual([DISCOVERY.netstatClean]);
    expect((await h.run('netstat -z')).stderr).toContain('invalid switch');
  });
});

describe('hashing the backup', () => {
  const archivePath = `E:\\Backups\\${PHASE_NAMES.backupArchive}`;
  const seed = (h: ReturnType<typeof makeHarness>, logHash: (data: string) => string) => {
    const data = buildArchive({ 'index.php': '<?php // clean' });
    h.fs.mkdir('/mnt/e/Backups', { parents: true });
    h.fs.writeFile(`/mnt/e/Backups/${PHASE_NAMES.backupArchive}`, data);
    h.fs.writeFile('/mnt/e/Backups/backup.log', `2003-11-12 23:00 OK ${PHASE_NAMES.backupArchive} ${logHash(data)}\n`);
    return data;
  };

  it('md5sum prints the digest and records the match with the log', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const data = seed(h, (d) => md5(bytes(d)));
    const out = await h.run(`md5sum "${archivePath}"`);
    expect(out.stdout).toBe(`${md5(bytes(data))}  ${archivePath}\n`);
    expect(h.discoveries()).toEqual([DISCOVERY.backupHashVerified]);
  });

  it('sha1sum matches a SHA-1 line in the log', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    seed(h, (d) => sha1(bytes(d)));
    expect((await h.run(`sha1sum "${archivePath}"`)).exitCode).toBe(0);
    expect(h.discoveries()).toEqual([DISCOVERY.backupHashVerified]);
  });

  it('md5sum against a SHA-1 log line, or a different file, records nothing', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    seed(h, (d) => sha1(bytes(d)));
    await h.run(`md5sum "${archivePath}"`);
    h.fs.writeFile('/home/op/other.txt', 'x');
    await h.run('md5sum other.txt');
    expect(h.discoveries()).toEqual([]);
  });

  it('a tampered archive does not match', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    seed(h, (d) => md5(bytes(d)));
    h.fs.writeFile(`/mnt/e/Backups/${PHASE_NAMES.backupArchive}`, buildArchive({ 'index.php': '<?php // infected' }));
    await h.run(`md5sum "${archivePath}"`);
    expect(h.discoveries()).toEqual([]);
  });

  it('logHashesFor reads only the lines that name the file', () => {
    const log = `a.zip ${'a'.repeat(32)}\n${PHASE_NAMES.backupArchive} ${'B'.repeat(40)}\n`;
    expect(logHashesFor(log, PHASE_NAMES.backupArchive)).toEqual(['b'.repeat(40)]);
  });

  it('md5 and sha1 of known text are the standard digests', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/home/op/abc.txt', 'abc');
    expect((await h.run('md5sum abc.txt')).stdout).toBe('900150983cd24fb0d6963f7d28e17f72  abc.txt\n');
    expect((await h.run('sha1sum abc.txt')).stdout).toBe('a9993e364706816aba3e25717850c26c9cd0d89d  abc.txt\n');
  });
});

describe('unzip and the archive format', () => {
  it('extracts into the destination, creating folders, and lists with -l', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/home/op/site.zip', buildArchive({ 'index.php': 'clean', 'wp-content/themes/a.css': 'body{}' }));
    expect((await h.run('unzip -l site.zip')).stdout).toContain('wp-content/themes/a.css');
    const out = await h.run('unzip site.zip -d C:\\srv\\site');
    expect(out.exitCode).toBe(0);
    expect(h.fs.readFile('/srv/site/wp-content/themes/a.css')).toMatchObject({ ok: true, value: 'body{}' });
  });

  it('does not overwrite without -o', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/home/op/site.zip', buildArchive({ 'index.php': 'new' }));
    h.fs.mkdir('/srv/site', { parents: true });
    h.fs.writeFile('/srv/site/index.php', 'old');
    expect((await h.run('unzip site.zip -d /srv/site')).exitCode).toBe(1);
    expect(h.fs.readFile('/srv/site/index.php')).toMatchObject({ value: 'old' });
    expect((await h.run('unzip -o site.zip -d /srv/site')).exitCode).toBe(0);
    expect(h.fs.readFile('/srv/site/index.php')).toMatchObject({ value: 'new' });
  });

  it('refuses a file that is not an archive, and one that climbs out of the destination', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.writeFile('/home/op/x.zip', 'plain text');
    expect((await h.run('unzip x.zip')).stderr).toContain('End-of-central-directory');
    h.fs.writeFile('/home/op/evil.zip', buildArchive({ '../escape.txt': 'x' }));
    expect((await h.run('unzip evil.zip -d /srv/site')).exitCode).toBe(9);
    expect(h.fs.exists('/srv/escape.txt')).toBe(false);
    expect((await h.run('unzip nope.zip')).exitCode).toBe(9);
  });

  it('safeEntryPath and parseArchive reject unsafe paths', () => {
    for (const bad of ['../a', 'a/../../b', '/etc/passwd', 'C:\\x', '', 'a\0b']) expect(safeEntryPath(bad)).toBeNull();
    expect(safeEntryPath('a\\b/./c')).toBe('a/b/c');
    expect(parseArchive(buildArchive({ ok: 'x' }))).toEqual({ ok: true, entries: [{ path: 'ok', content: 'x' }] });
    expect(parseArchive('PK\u0003\u0004SERAZIP1\n{nope').ok).toBe(false);
  });
});

describe('mysql', () => {
  const dump = 'C:\\Recovered\\db_clean.sql';

  it('DROP USER removes backup@% and says what a wrong account does', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run(`mysql -e "DROP USER '${PHASE_NAMES.rogueDbUser}'@'${PHASE_NAMES.rogueDbHost}'"`)).exitCode).toBe(0);
    expect(h.sim().db.accounts.some((a) => a.user === 'backup')).toBe(false);
    const again = await h.run(`mysql -e "DROP USER 'backup'@'%'"`);
    expect(again.exitCode).toBe(1);
    expect(again.stderr).toContain('ERROR 1396');
    expect((await h.run(`mysql -e "DROP USER 'root'@'localhost'"`)).exitCode).toBe(1);
  });

  it('ALTER USER and UPDATE wp_users rotate each credential', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    await h.run(`mysql -e "ALTER USER 'root'@'localhost' IDENTIFIED BY 'n3w-Root-pw'"`);
    await h.run(`mysql -e "ALTER USER 'wpuser'@'localhost' IDENTIFIED BY 'n3w-Site-pw'"`);
    expect(h.sim().db.wpUsers[0]!.rotated).toBe(false);
    await h.run(`mysql wordpress -e "UPDATE wp_users SET user_pass=MD5('n3w-Admin-pw') WHERE user_login='admin'"`);
    expect(h.sim().db.accounts.filter((a) => a.rotated).map((a) => a.user).sort()).toEqual(['root', 'wpuser']);
    expect(h.sim().db.wpUsers[0]!.rotated).toBe(true);
  });

  it('UPDATE needs a database and a privileged user; an empty password is refused', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const sql = `UPDATE wp_users SET user_pass=MD5('pw') WHERE user_login='admin'`;
    expect((await h.run(`mysql -e "${sql}"`)).stderr).toContain('ERROR 1046');
    expect((await h.run(`mysql -u backup wordpress -e "${sql}"`)).stderr).toContain('ERROR 1045'); // no backup@localhost account
    expect((await h.run(`mysql wordpress -e "UPDATE wp_users SET user_pass=MD5('') WHERE user_login='admin'"`)).exitCode).toBe(1);
    expect((await h.run(`mysql -u wpuser wordpress -e "${sql}"`)).exitCode).toBe(0);
    expect((await h.run(`mysql -u wpuser -e "DROP USER 'backup'@'%'"`)).stderr).toContain('ERROR 1227');
    expect(h.sim().db.accounts.some((a) => a.user === 'backup')).toBe(true);
  });

  it('source imports a dump into the database named on the command line', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    h.fs.mkdir('/Recovered', { parents: true });
    h.fs.writeFile('/Recovered/db_clean.sql', '-- clean dump\n');
    expect((await h.run(`mysql -e "source ${dump}"`)).stderr).toContain('ERROR 1046');
    expect((await h.run(`mysql other -e "source ${dump}"`)).stderr).toContain('ERROR 1049');
    expect((await h.run(`mysql wordpress -e "source ${dump}"`)).exitCode).toBe(0);
  });

  it('source of a missing file fails and records nothing', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run(`mysql wordpress -e "source ${dump}"`)).stderr).toContain('Failed to open file');
    expect(h.sim().db.imports).toEqual([]);
    h.fs.mkdir('/Recovered', { parents: true });
    h.fs.writeFile('/Recovered/db_clean.sql', '-- clean\n');
    expect((await h.run(`mysql ${PHASE_NAMES.dbName} -e "source ${dump}"`)).exitCode).toBe(0);
    expect(h.sim().db.imports).toEqual(['C:/Recovered/db_clean.sql']);
  });

  it('SELECT lists accounts, and unknown SQL gives a syntax error', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const out = (await h.run(`mysql -e "SELECT user,host FROM mysql.user"`)).stdout;
    expect(out).toMatch(/\| backup\s+\| %\s+\|/);
    expect((await h.run('mysql -e "DELETE FROM everything"')).stderr).toContain('ERROR 1064');
    expect((await h.run('mysql')).stderr).toContain('interactive mode');
  });
});

describe('the manifest is the contract', () => {
  it('every manifest command exists in the registry', () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    for (const spec of STAGE2_COMMANDS) expect(h.registry.get(spec.name), spec.name).toBeDefined();
    for (const name of INSTALLED_NAMES) expect(h.registry.get(name), name).toBeDefined();
  });

  it('no command rejects a flag its manifest entry lists, and each rejects one it does not', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    for (const spec of STAGE2_COMMANDS) {
      if (!INSTALLED_NAMES.includes(spec.name)) continue;
      for (const flag of spec.flags) {
        const r = await h.run(`${spec.name} ${flag}`);
        expect(r.stderr, `${spec.name} ${flag}`).not.toMatch(/invalid switch|invalid option/);
      }
      const probe = spec.flags.some((f) => f.startsWith('/')) ? '/zzz' : '-zzz';
      const r = await h.run(`${spec.name} ${probe}`);
      expect(r.stderr, spec.name).toContain(`invalid switch: ${probe}`);
    }
  });
});

describe('the hints work as typed', () => {
  const table = en as Record<string, string>;
  const params = stage2Params();
  const linesOf = (s: string) => [...s.matchAll(/`([^`]*)`/g)].map((m) => m[1]!).filter((x) => x.startsWith('$ ')).map((x) => x.slice(2).trim());
  const lines = ALL_ITEMS.flatMap((item) => linesOf(formatText(table[textKey.itemHint(item.id, 3)] ?? '', params)).map((line) => ({ id: item.id, line })));

  it('finds the tier 3 command lines to run', () => {
    expect(lines.length).toBeGreaterThanOrEqual(25);
  });

  it.each(lines.map((l) => [l.id, l.line]))('item %s: "%s" runs without a syntax, flag or command error', async (_id, line) => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const out = await h.run(line!);
    expect(out.stderr).not.toMatch(/invalid switch|invalid option|command not found|Invalid syntax|syntax of the command|usage:|interactive mode|Confirmation is required|bash:/i);
  });
});

describe('barks from the commands', () => {
  it('dropping backup@% earns the account bark, and dropping another account does not', () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const bark = (user: string, host: string) => {
      const action = { t: 'db/drop-user', user, host } as const;
      return planBark(barkEventForSim(action.t, h.sim(), action)!, EXPECTED_PINS, BARK_INDEX);
    };
    expect(bark('backup', '%')?.key).toBe(textKey.bark('sim', 'db-account-dropped', 'right'));
    expect(bark('wpuser', 'localhost')).toBeNull();
  });

  it('a refused delete reaches the narrator as a denial with the story code', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    await h.run(`del "${STAGER}"`);
    expect(h.denied).toEqual([{ type: 'binary/delete', code: 'evidence-not-kept' }]);
  });
});
describe('mysql, looking at the WordPress tables (plot steps 14 to 16)', () => {
  it('lists the tables and shows the rogue admin next to admin', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('mysql wordpress -e "SHOW TABLES"')).stdout).toContain('wp_posts');
    const users = (await h.run('mysql wordpress -e "SELECT ID, user_login, user_registered FROM wp_users"')).stdout;
    expect(users).toContain('admin');
    expect(users).toContain('wp_support');
    expect(users).toContain('2003-11-21 02:56:09');
    expect((await h.run('mysql wordpress -e "SELECT * FROM wp_users WHERE user_login = \'wp_support\'"')).stdout).toContain('support@mail-relay.invalid');
  });
  it('shows the edited post with a post_modified equal to the post.php request, and the clean dump restores it', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    const q = 'mysql wordpress -e "SELECT ID, post_title, post_modified FROM wp_posts ORDER BY post_modified DESC LIMIT 1"';
    expect((await h.run(q)).stdout).toContain('2003-11-21 03:00:55');
    expect((await h.run('mysql wordpress -e "SELECT option_value FROM wp_options WHERE option_name = \'permalink_structure\'"')).stdout).not.toContain('%postname%');
    h.step({ t: 'db/import', file: `E:/Backups/${PHASE_NAMES.cleanDump}` });
    expect((await h.run(q)).stdout).not.toContain('2003-11-21 03:00:55');
    expect((await h.run('mysql wordpress -e "SELECT user_login FROM wp_users"')).stdout).not.toContain('wp_support');
  });
  it('refuses an unknown table or column in the words of the server', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('mysql wordpress -e "SELECT * FROM wp_nothing"')).stderr).toContain('ERROR 1146');
    expect((await h.run('mysql wordpress -e "SELECT nope FROM wp_users"')).stderr).toContain('ERROR 1054');
  });
  it('sudo mysql lists the accounts, backup among them (step 16)', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    expect((await h.run('sudo mysql -e "SELECT user,host FROM mysql.user;"')).stdout).toContain('backup');
  });
});
describe('cat of the hosts file (item pe-6)', () => {
  it('records the discovery while the poisoned lines are in it, and not for another file', async () => {
    const h = makeHarness({ sim: SAFE_BOOT });
    await h.run('cat /home/op/readme.txt');
    expect(h.discoveries()).not.toContain('hosts:poisoned');
    expect((await h.run('cat /SERA/system32/drivers/etc/hosts')).exitCode).toBe(0);
    expect(h.discoveries()).toContain(POISONED_HOSTS.discovery);
  });
});
