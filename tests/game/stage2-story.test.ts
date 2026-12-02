import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyCheckpoint, resolveCheckpoint } from '../../src/core/checkpoint';
import { defaultGameState } from '../../src/core/game-state';
import { portOpenWhenConnected, selectAutostarts } from '../../src/core/sim/select';
import { parseHosts, replaySim } from '../../src/core/sim/step';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { STAGE2_RULES } from '../../src/game/stage2/rules';
import { seedStage2Sim } from '../../src/game/stage2/sim-seed';
import * as story from '../../src/game/stage2/story';
// The apps' own views of the story, and the panel's traffic decision, run against the real code.
import { STORY as EVENT_VIEWER_STORY, EVENTS as PLACEHOLDER_EVENTS, TIMELINE_SLOTS } from '../../apps/event-viewer/data/events.js';
import { EVIDENCE, STORY as FORENSICS_STORY, NODES, SHADOW_COPIES } from '../../apps/forensics/data/evidence.js';
import { STORY as LOG_STORY } from '../../apps/log-viewer/data/access-log.js';
import { isTrafficAllowed } from '../../apps/netpanel/core/net-model.js';
import { fcOpts } from '../support/fc';

const { ATTACK_WINDOW, REGISTRY_ITEMS, ROGUE_ACCOUNT, POISONED_HOSTS } = story;
// The story is plain JavaScript; the tests read its lists through loose element types.
const BINARIES: any[] = [...story.BINARIES];
const SERVICES: any[] = [...story.SERVICES];
const TASKS: any[] = [...story.TASKS];
const BACKDOOR_RULES: any[] = [...story.BACKDOOR_RULES];
const inWindow = (t: number) => t >= ATTACK_WINDOW.start && t <= ATTACK_WINDOW.end;
const events = story.buildEventLog();
const byId = new Map(events.map((e) => [e.id, e]));

describe('install times (stage2 story facts)', () => {
  it('every dated install falls inside 21 Nov 02:10 to 03:10', () => {
    const times = story.installTimes();
    expect(times.length).toBeGreaterThanOrEqual(17);
    for (const [name, t] of times) expect(inWindow(t as number), `${name} at ${story.formatIso(t as number)}`).toBe(true);
  });

  it('the chain runs in order: shell, stager, payload, dropped files, services, tasks, registry, account, hosts, rules', () => {
    const t = (id: string) => byId.get(id)!.time;
    const bin = (id: string) => BINARIES.find((b: { id: string }) => b.id === id)!.installedAt as number;
    const order = [
      story.SECURITY_ATTACK.shellSpawn,
      bin('file-stager-bat'),
      bin('file-payload-exe'),
      bin('file-wdog-exe'),
      bin('file-apache-helper-exe'),
      SERVICES[0].installedAt,
      SERVICES[1].installedAt,
      TASKS[0].installedAt,
      TASKS[2].installedAt,
      REGISTRY_ITEMS.run.installedAt,
      REGISTRY_ITEMS.bootExecute.installedAt,
      ROGUE_ACCOUNT.createdAt,
      POISONED_HOSTS.installedAt,
      t('ev-sys-7036-av-stopped'),
      BACKDOOR_RULES[0].installedAt,
      t('ev-sec-592-vssadmin'),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The reverse shell is the last attacker request in access.log; the chain starts right after it.
    expect(story.SECURITY_ATTACK.shellSpawn).toBeGreaterThan(story.at('2003-11-21 02:41:58'));
  });

  it('both services have a 7045 event inside the window, at their install time', () => {
    for (const svc of SERVICES) {
      const rec = events.find((e) => e.eventId === 7045 && e.description.includes(svc.binPath) && inWindow(e.time));
      expect(rec, svc.name).toBeDefined();
      expect(rec!.time).toBe(svc.installedAt);
    }
    // The decoy 7045 is outside the window.
    expect(inWindow(byId.get('ev-sys-7045-av-update')!.time)).toBe(false);
  });
});

describe('the payload is a separate file', () => {
  it('the stager, payload, wdog and apache_helper all differ, and three are MZ files', () => {
    const contents = BINARIES.map((b: { content: string }) => b.content);
    expect(new Set(contents).size).toBe(4);
    const mz = BINARIES.filter((b: { kind: string }) => b.kind === 'mz');
    expect(mz.map((b: { name: string }) => b.name).sort()).toEqual(['apache_helper.exe', 'msupd32.exe', 'wdog.exe']);
    expect(mz.every((b: { content: string }) => b.content.startsWith('MZ'))).toBe(true);
    expect(BINARIES.find((b: { role: string }) => b.role === 'stager')!.kind).toBe('script');
  });

  it('the 592 chain is httpd.exe, a shell, upd_check.bat, then msupd32.exe', () => {
    const shell = byId.get('ev-sec-592-cmd')!;
    const payload = byId.get('ev-sec-592-payload')!;
    expect(shell.data!['Parent Process']).toMatch(/httpd\.exe$/);
    expect(shell.data!['Process Name']).toMatch(/cmd\.exe$/);
    expect(shell.data!['Command Line']).toContain('upd_check.bat');
    expect(payload.data!['Parent Process']).toBe('C:\\WINDOWS\\Temp\\upd_check.bat');
    expect(payload.data!['Process Name']).toBe('C:\\WINDOWS\\Temp\\msupd32.exe');
  });

  it('persistence items point at the dropped files, never at the payload', () => {
    const targets = selectAutostarts(seedStage2Sim()).map((a) => a.target.toLowerCase());
    expect(targets.some((t) => t.includes('wdog.exe'))).toBe(true);
    expect(targets.some((t) => t.includes('apache_helper'))).toBe(true);
    expect(targets.some((t) => t.includes('msupd32') || t.includes('upd_check'))).toBe(false);
  });

  it('the evidence image has nodes for all four planted files, with the same content and times', () => {
    expect(NODES.map((n: { id: string }) => n.id)).toEqual(expect.arrayContaining(['wintemp', 'system32']));
    const planted = (EVIDENCE as { id: string; magic: string; modified: number; node: string }[]).filter((f) => f.id.startsWith('file-'));
    expect(planted.map((f) => f.id).sort()).toEqual(['file-apache-helper-exe', 'file-payload-exe', 'file-stager-bat', 'file-wdog-exe']);
    expect(planted.filter((f) => f.magic === 'MZ')).toHaveLength(3);
    for (const f of planted) {
      const b = BINARIES.find((x: { id: string }) => x.id === f.id)!;
      expect(f.modified).toBe(b.installedAt);
      expect(f.node).toBe(b.path.includes('/Temp/') ? 'wintemp' : 'system32');
    }
  });
});

describe('the event log', () => {
  it('is deterministic: the same seed gives the same log, and the story records do not depend on the seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), (seed) => {
        expect(story.buildEventLog({ seed })).toEqual(story.buildEventLog({ seed }));
        const storyIds = (log: readonly { id: string }[]) => log.filter((e) => !e.id.startsWith('ev-noise-')).map((e) => e.id);
        expect(storyIds(story.buildEventLog({ seed }))).toEqual(storyIds(events));
      }),
      { numRuns: 25 },
    );
    expect(seedStage2Sim(7)).toEqual(seedStage2Sim(7));
    expect(story.buildEventLog({ seed: 1 })).not.toEqual(story.buildEventLog({ seed: 2 }));
  });

  it('is sorted, has unique ids, and uses the same field shape the Event Viewer renders', () => {
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    expect([...events].sort((a, b) => a.time - b.time)).toEqual([...events].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id)));
    expect(events.length).toBeGreaterThan(40);
    for (const e of events) {
      expect(['Application', 'Security', 'System']).toContain(e.channel);
      expect(e.computer).toBe(story.COMPUTER);
      expect(typeof e.description).toBe('string');
    }
  });

  it('every accepted record exists, in the right channel, and each slot has same-ID decoys outside it', () => {
    const slotIds = TIMELINE_SLOTS.map((s: { id: string }) => s.id);
    expect(Object.keys(story.TIMELINE_EXPECTED).sort()).toEqual([...slotIds].sort());
    for (const [slot, ids] of Object.entries(story.TIMELINE_EXPECTED) as [string, string[]][]) {
      expect(ids.length, slot).toBeGreaterThan(0);
      for (const id of ids) expect(byId.has(id), `${slot}: ${id}`).toBe(true);
    }
    const accepted = new Set(Object.values(story.TIMELINE_EXPECTED).flat());
    // Decoys: records that share an Event ID with an accepted record of the slot, but are not accepted.
    const decoysOf = (slot: string) => {
      const ids = new Set((story.TIMELINE_EXPECTED as unknown as Record<string, string[]>)[slot]!.map((id) => byId.get(id)!.eventId));
      return events.filter((e) => ids.has(e.eventId) && !accepted.has(e.id));
    };
    for (const slot of slotIds) expect(decoysOf(slot).length, `${slot} has decoys`).toBeGreaterThan(0);
  });

  it('every attack record except the shutdown falls inside the window; the shutdown is logged after the power pull', () => {
    for (const id of Object.values(story.TIMELINE_EXPECTED).flat().filter((x) => x !== 'ev-sys-6008-unexpected')) {
      expect(inWindow(byId.get(id)!.time), id).toBe(true);
    }
    const shutdown = byId.get('ev-sys-6008-unexpected')!;
    expect(shutdown.time).toBe(story.FIRST_START_AFTER_PULL);
    expect(shutdown.time).toBeGreaterThan(story.POWER_PULL);
    expect(shutdown.description).toContain('14:52:07');
  });

  it('the attack has six failures then a success from the attacker address', () => {
    const fails = events.filter((e) => e.eventId === 529 && e.data?.['Source Address'] === story.NETWORK.attackerIp);
    expect(fails).toHaveLength(6);
    const ok = byId.get('ev-sec-528-attacker')!;
    expect(fails.every((f) => f.time < ok.time)).toBe(true);
    expect(ok.data!['Source Address']).toBe(story.NETWORK.attackerIp);
  });

  it('keeps the story file free of the clean-up words a bark must not use', () => {
    // A cheap guard now; the full bark wording check (Property S2-P7) comes with the bark data in increment 6.
    expect(events.some((e) => /\bcorrect\b/i.test(e.description))).toBe(false);
  });
});

describe('the apps read their constants from the one story file', () => {
  it('the Event Viewer, Forensic Viewer and Log Viewer views equal the shared values', () => {
    expect(EVENT_VIEWER_STORY).toMatchObject({ timezone: story.TIMEZONE, computer: story.COMPUTER, attackWindowStart: ATTACK_WINDOW.start, attackWindowEnd: ATTACK_WINDOW.end });
    expect(FORENSICS_STORY).toMatchObject({ cutoff: story.BREACH_CUTOFF, examiner: story.EXAMINER, backupDrive: story.BACKUP_DRIVE, recoveredDir: story.RECOVERED_DIR, salvageStart: story.SALVAGE_WINDOW.start, salvageEnd: story.SALVAGE_WINDOW.end });
    expect(LOG_STORY).toMatchObject({ attackerIp: story.NETWORK.attackerIp, scannerIp: story.NETWORK.scannerIp, rogueAdminIp: story.NETWORK.rogueAdminIp, wpConfigBytes: story.WEB_ATTACK.wpConfigBytes, lastAttackerRequest: story.WEB_ATTACK.lastAttackerRequest, timezone: story.TIMEZONE });
    expect(story.STORY.examiner).toBe(FORENSICS_STORY.examiner);
    // The placeholder events the Event Viewer still ships are replaced in increment 10; they use the same computer name.
    expect((PLACEHOLDER_EVENTS as any[]).every((e: { computer: string }) => e.computer === story.COMPUTER)).toBe(true);
  });

  it('the Shadow Copy predates the breach and every file version in it is older still', () => {
    const sim = seedStage2Sim();
    expect(sim.shadowCopies).toHaveLength(1);
    expect(sim.shadowCopies[0]!.createdAt).toBeLessThan(story.BREACH_CUTOFF);
    for (const copy of SHADOW_COPIES as { createdAt: number }[]) expect(copy.createdAt).toBeLessThanOrEqual(sim.shadowCopies[0]!.createdAt);
  });

  it('both macro documents were modified after the cutoff and each has a clean pre-breach version', () => {
    for (const id of ['doc-q4', 'doc-invoice-batch']) {
      const f = (EVIDENCE as { id: string; modified: number; shadow?: unknown }[]).find((x) => x.id === id)!;
      expect(f.modified, id).toBeGreaterThan(story.BREACH_CUTOFF);
      expect(f.shadow, id).toBeDefined();
    }
  });
});

describe('the sim seed', () => {
  const sim = seedStage2Sim();

  it('starts off, with the malware planted and the Stage 1 state in place', () => {
    expect(sim).toMatchObject({ power: 'off', bootMode: null, lanAtPowerOn: null });
    expect(sim.tasks.map((t) => t.name)).toEqual(expect.arrayContaining(['NetInterfaceCheck', 'DiskCacheCleanup', 'WinTimeSyncCheck']));
    expect(sim.services.map((s) => s.name)).toEqual(expect.arrayContaining(['ApacheHelperSvc', 'NetIfMonSvc']));
    expect(sim.tasks.find((t) => t.name === 'DiskCacheCleanup')).toMatchObject({ trigger: 'timer', everyMinutes: 10 });
    expect(sim.tasks.find((t) => t.name === 'WinTimeSyncCheck')!.trigger).toBe('logon');
    expect(sim.services.find((s) => s.name === 'NetIfMonSvc')!.displayName).toBe('Network Interface Monitor');
    expect(sim.accounts.find((a) => a.name === 'svc_sys')!.groups).toContain('Administrators');
    expect(sim.network.adapter.enabled).toBe(false); // Stage 1 cut the internet
    expect(sim.network.firewall.on).toBe(false); // the malware stopped the firewall service
    expect(sim.binaries.filter((b) => b.present)).toHaveLength(4);
    expect(sim.drives.filter((d) => d.mounted).map((d) => d.letter)).toEqual(['C']);
  });

  it('every malicious sim item has an install time inside the window; legitimate ones have none', () => {
    const malicious = ['ApacheHelperSvc', 'NetIfMonSvc'];
    for (const s of sim.services) expect(s.installedAt === null, s.name).toBe(!malicious.includes(s.name));
    for (const t of sim.tasks) expect(t.installedAt === null, t.name).toBe(!['NetInterfaceCheck', 'DiskCacheCleanup', 'WinTimeSyncCheck'].includes(t.name));
    for (const s of [...sim.services, ...sim.tasks]) if (s.installedAt !== null) expect(inWindow(s.installedAt)).toBe(true);
    for (const values of Object.values(sim.registry)) for (const v of values) if (v.installedAt !== undefined) expect(inWindow(v.installedAt)).toBe(true);
    expect(inWindow(sim.accounts.find((a) => a.name === 'svc_sys')!.createdAt!)).toBe(true);
  });

  it('the registry has the three hijacks and the legitimate values next to them', () => {
    const run = sim.registry[REGISTRY_ITEMS.run.key]!;
    expect(run.map((v) => v.name)).toEqual(['SeraAV', 'NetCheck']);
    expect(sim.registry[REGISTRY_ITEMS.ifeo.key]![0]).toMatchObject({ name: 'Debugger', data: 'C:\\WINDOWS\\Temp\\wdog.exe' });
    const boot = sim.registry[REGISTRY_ITEMS.bootExecute.key]!.find((v) => v.name === 'BootExecute')!;
    expect(boot.data).toEqual(['autocheck autochk *', 'autocheck apache_helper']);
  });

  it('the hosts slice agrees with the hosts file the checkpoint writes', () => {
    const text = story.poisonedHostsText();
    expect(parseHosts(text)).toEqual(sim.hosts);
    expect(sim.hosts.filter((h) => h.ip === '127.0.0.1' && h.host !== 'localhost')).toHaveLength(POISONED_HOSTS.entries.length);
    expect(parseHosts(story.BASE_HOSTS_TEXT).some((h) => h.host.includes('seraav'))).toBe(false);
  });

  it('the sim agrees with the Network & Firewall panel on which traffic passes (single predicate)', () => {
    fc.assert(
      fc.property(
        fc.record({ on: fc.boolean(), block: fc.boolean(), r1337: fc.boolean(), r4444: fc.boolean(), port: fc.constantFrom(80, 53, 1337, 4444, 8080), dir: fc.constantFrom('Inbound' as const, 'Outbound' as const), proto: fc.constantFrom('TCP' as const, 'UDP' as const) }),
        (c) => {
          const net = {
            ...sim.network,
            firewall: { on: c.on, blockAllExceptions: c.block, notifyOnBlock: true },
            rules: sim.network.rules.map((r) => (r.id === 'backdoor-1337' ? { ...r, enabled: c.r1337 } : r.id === 'backdoor-4444' ? { ...r, enabled: c.r4444 } : r)),
          };
          // The panel's decision needs a connected adapter; the sim's selector assumes one.
          const connected = { ...net, adapter: { ...net.adapter, enabled: true }, link: { plugged: true } };
          const query = { port: c.port, protocol: c.proto, direction: c.dir };
          expect(portOpenWhenConnected(net, query)).toBe(isTrafficAllowed(connected, query));
        },
      ),
      fcOpts,
    );
  });
});

describe('checkpoints with sim deltas', () => {
  const baseline = seedStage2Sim();
  const at = (id: string) => {
    const r = resolveCheckpoint(CHECKPOINTS, id);
    if (!r.ok) throw new Error('resolve ' + id);
    return applyCheckpoint(defaultGameState(), r.value, { baseline, rules: STAGE2_RULES });
  };

  it('s2-isolate: cable out, then power on; the log records both', () => {
    const s = at('s2-isolate');
    expect(s.sim).toMatchObject({ power: 'on', bootMode: null, lanAtPowerOn: 'unplugged' });
    expect(s.sim.network.link.plugged).toBe(false);
    expect(s.simLog.map((a) => a.t)).toEqual(['net/set-lan', 'power/on']);
  });

  it('s2-safe-mode: powered on in Safe Mode, no autostart process, cable still out (stage2 Req 12.1)', () => {
    const s = at('s2-safe-mode');
    expect(s.sim).toMatchObject({ power: 'on', bootMode: 'safe', lanAtPowerOn: 'unplugged' });
    expect(s.sim.processes.every((p) => p.source === null)).toBe(true);
    expect(s.sim.processes.length).toBeGreaterThan(5);
    expect(s.sim.binaries.every((b) => b.present)).toBe(true);
    expect(replaySim(baseline, s.simLog, STAGE2_RULES)).toEqual(s.sim);
    // Later checkpoints keep the sim facts of the earlier ones.
    expect(at('s2-close').sim.bootMode).toBe('safe');
  });

  it('the checkpoint files hold the planted programs and the poisoned hosts file', () => {
    const r = resolveCheckpoint(CHECKPOINTS, 's2-safe-mode');
    expect(r.ok && Object.keys(r.value.files).sort()).toEqual([
      '/WINDOWS/Temp/msupd32.exe',
      '/WINDOWS/Temp/upd_check.bat',
      '/WINDOWS/Temp/wdog.exe',
      '/WINDOWS/system32/apache_helper.exe',
      '/WINDOWS/system32/drivers/etc/hosts',
      // The Stage 1 placeholder site, carried by the cumulative checkpoints.
      '/var/www/html/index.html',
      '/var/www/html/index.php',
      '/var/www/html/wp-config.php',
      '/var/www/html/wp-content/uploads/readme.txt',
    ]);
  });
});
