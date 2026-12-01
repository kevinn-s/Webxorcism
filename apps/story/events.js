/**
 * The Stage 2 event logs, generated from the story file and a seed (Core Req 14.6): the malicious records, the
 * decoys that share their Event IDs, and background noise. Same story and seed give the same log.
 *
 * Record shape: apps/event-viewer/core/event-model.js (`EventRecord`). Timeline slot ids match
 * `TIMELINE_SLOTS` in apps/event-viewer/data/events.js.
 */
import { COMPUTER, FIRST_START_AFTER_PULL, POWER_PULL, NETWORK, SECURITY_ATTACK } from './constants.js';
import { BINARIES, BACKDOOR_RULES, ROGUE_ACCOUNT, SERVICES } from './malware.js';
import { createRandom, DEFAULT_SEED } from './random.js';
import { at, formatIso } from './time.js';

const SCM = 'Service Control Manager';
const DOMAIN = 'SERASOFT';
const HTTPD = 'C:\\Program Files\\Apache\\bin\\httpd.exe';
const CMD = 'C:\\WINDOWS\\system32\\cmd.exe';
const bin = id => BINARIES.find(b => b.id === id);
const STAGER = bin('file-stager-bat').winPath;
const PAYLOAD = bin('file-payload-exe').winPath;

/** The accepted records per timeline slot (content.md "Timeline slot accepted records"). */
export const TIMELINE_EXPECTED = Object.freeze({
  'initial-access': Object.freeze(['ev-sec-528-attacker']),
  execution: Object.freeze(['ev-sec-592-payload']),
  persistence: Object.freeze(SERVICES.map(s => `ev-sys-7045-${s.name === 'ApacheHelperSvc' ? 'apachehelper' : 'netifmon'}`)),
  'account-creation': Object.freeze(['ev-sec-624-svcsys', 'ev-sec-636-svcsys', 'ev-sec-592-net-user', 'ev-sec-592-net-localgroup']),
  'defense-evasion': Object.freeze(['ev-sys-7036-av-stopped', 'ev-sys-7036-fw-stopped', 'ev-sec-592-vssadmin']),
  'wiper-shutdown': Object.freeze(['ev-sys-6008-unexpected'])
});

/** Ids of the records that are part of the attack (accepted or not): used by bark and fixture tests. */
export const ATTACK_RECORD_IDS = Object.freeze(new Set([...Object.values(TIMELINE_EXPECTED).flat(), 'ev-sec-592-cmd']));

const make = (id, channel, level, eventId, time, source, user, category, description, data) =>
  Object.freeze({
    id,
    channel,
    level,
    eventId,
    time,
    source,
    user,
    category,
    computer: COMPUTER,
    description,
    ...(data ? { data: Object.freeze(data) } : {})
  });

const sec = (id, eventId, level, wall, user, category, description, data) =>
  make(id, 'Security', level, eventId, typeof wall === 'number' ? wall : at(wall), 'Security', user, category, description, data);
const sys = (id, eventId, level, wall, source, user, description, data) =>
  make(id, 'System', level, eventId, typeof wall === 'number' ? wall : at(wall), source, user, 'None', description, data);
const app = (id, eventId, level, wall, source, user, description) =>
  make(id, 'Application', level, eventId, typeof wall === 'number' ? wall : at(wall), source, user, 'None', description);

function logonText(user, type, from, ok) {
  return [
    ok ? 'Successful Network Logon:' : 'Logon Failure:',
    ok ? '' : '\tReason:\t\tUnknown user name or bad password',
    `\tUser Name:\t${user}`,
    `\tDomain:\t\t${DOMAIN}`,
    `\tLogon Type:\t${type}`,
    `\tSource Network Address:\t${from}`
  ]
    .filter(Boolean)
    .join('\n');
}

/** The records that tell the attack, plus the decoys that share their Event IDs. */
function storyEvents() {
  const attacker = NETWORK.attackerIp;
  const out = [];

  // Initial access: a burst of failures, then a network logon with a reused password. Not every failure is the attack.
  const burst = [
    ['Administrator', '02:28:14'],
    ['Administrator', '02:28:21'],
    ['admin', '02:28:29'],
    ['webadmin', '02:28:36'],
    ['webadmin', '02:28:44'],
    ['Administrator', '02:28:52']
  ];
  burst.forEach(([user, clock], i) =>
    out.push(sec(`ev-sec-529-attack-${i + 1}`, 529, 'Audit Failure', `2003-11-21 ${clock}`, 'N/A', 'Logon/Logoff', logonText(user, 3, attacker, false), { 'Source Address': attacker })),
  );
  out.push(
    sec('ev-sec-528-attacker', 528, 'Audit Success', SECURITY_ATTACK.logon, `${DOMAIN}\\webadmin`, 'Logon/Logoff', logonText('webadmin', 3, attacker, true), {
      'Source Address': attacker,
      'Logon ID': '(0x0,0x2A91C4)'
    }),
  );

  // Execution: httpd.exe starts a shell, the shell runs the stager, the stager starts the payload.
  out.push(
    sec('ev-sec-592-cmd', 592, 'Audit Success', SECURITY_ATTACK.shellSpawn, 'SYSTEM', 'Detailed Tracking', 'A new process has been created.\nA shell was started by the web server.', {
      'Process Name': CMD,
      'Parent Process': HTTPD,
      'Command Line': `cmd.exe /c ${STAGER}`,
      'Logon ID': '(0x0,0x3E7)'
    }),
    sec('ev-sec-592-payload', 592, 'Audit Success', '2003-11-21 02:43:05', 'SYSTEM', 'Detailed Tracking', 'A new process has been created.\nThe program was started by a batch script.', {
      'Process Name': PAYLOAD,
      'Parent Process': STAGER,
      'Command Line': 'msupd32.exe -install -q',
      'Logon ID': '(0x0,0x3E7)'
    }),
  );

  // Persistence: both services are installed inside the attack window.
  out.push(
    sys('ev-sys-7045-apachehelper', 7045, 'Information', SERVICES[0].installedAt, SCM, 'N/A', `A service was installed in the system.\nService Name:  ${SERVICES[0].name}\nService File Name:  ${SERVICES[0].binPath}\nService Type:  user mode service\nService Start Type:  auto start\nService Account:  LocalSystem`),
    sys('ev-sys-7045-netifmon', 7045, 'Information', SERVICES[1].installedAt, SCM, 'N/A', `A service was installed in the system.\nService Name:  ${SERVICES[1].displayName}\nService File Name:  ${SERVICES[1].binPath}\nService Type:  user mode service\nService Start Type:  auto start\nService Account:  LocalSystem`),
  );

  // Account creation. The two net.exe records show how it was done (living off the land).
  out.push(
    sec('ev-sec-592-net-user', 592, 'Audit Success', '2003-11-21 02:47:25', 'SYSTEM', 'Detailed Tracking', 'A new process has been created.', {
      'Process Name': 'C:\\WINDOWS\\system32\\net.exe',
      'Parent Process': CMD,
      'Command Line': 'net user svc_sys * /add',
      'Logon ID': '(0x0,0x3E7)'
    }),
    sec('ev-sec-624-svcsys', 624, 'Audit Success', ROGUE_ACCOUNT.createdAt, 'SYSTEM', 'Account Management', `User Account Created:\n\tNew Account Name:\t${ROGUE_ACCOUNT.name}\n\tNew Domain:\t${DOMAIN}\n\tCaller User Name:\tSYSTEM`),
    sec('ev-sec-592-net-localgroup', 592, 'Audit Success', '2003-11-21 02:47:32', 'SYSTEM', 'Detailed Tracking', 'A new process has been created.', {
      'Process Name': 'C:\\WINDOWS\\system32\\net.exe',
      'Parent Process': CMD,
      'Command Line': 'net localgroup administrators svc_sys /add',
      'Logon ID': '(0x0,0x3E7)'
    }),
    sec('ev-sec-636-svcsys', 636, 'Audit Success', ROGUE_ACCOUNT.addedToAdminsAt, 'SYSTEM', 'Account Management', `Security Enabled Local Group Member Added:\n\tMember Name:\t${DOMAIN}\\${ROGUE_ACCOUNT.name}\n\tTarget Account Name:\tAdministrators\n\tCaller User Name:\tSYSTEM`),
  );

  // Defense evasion: protection stopped, shadow copies attacked (interrupted by the power pull).
  out.push(
    sys('ev-sys-7036-av-stopped', 7036, 'Information', '2003-11-21 02:50:05', SCM, 'N/A', 'The SeraAV Realtime Protection service entered the stopped state.'),
    sys('ev-sys-7036-fw-stopped', 7036, 'Information', '2003-11-21 02:50:09', SCM, 'N/A', 'The SeraOS Firewall service entered the stopped state.'),
    sec('ev-sec-592-vssadmin', 592, 'Audit Success', '2003-11-21 02:52:30', 'SYSTEM', 'Detailed Tracking', 'A new process has been created.', {
      'Process Name': 'C:\\WINDOWS\\system32\\vssadmin.exe',
      'Parent Process': CMD,
      'Command Line': 'vssadmin delete shadows /all /quiet',
      'Logon ID': '(0x0,0x3E7)'
    }),
  );

  // Wiper and shutdown: logged at the next start, after the power was pulled.
  out.push(
    sys('ev-sys-6008-unexpected', 6008, 'Error', FIRST_START_AFTER_PULL, 'EventLog', 'N/A', `The previous system shutdown at ${formatIso(POWER_PULL).slice(11, 19)} on 21/11/2003 was unexpected.`),
  );

  // Decoys that share an Event ID but belong to normal life.
  out.push(
    sec('ev-sec-624-helpdesk', 624, 'Audit Success', '2003-11-14 10:12:40', `${DOMAIN}\\Administrator`, 'Account Management', `User Account Created:\n\tNew Account Name:\thelpdesk\n\tNew Domain:\t${DOMAIN}\n\tCaller User Name:\tAdministrator`),
    sys('ev-sys-7045-av-update', 7045, 'Information', '2003-11-04 09:15:22', SCM, 'N/A', 'A service was installed in the system.\nService Name:  SeraAV Update Service\nService File Name:  C:\\Program Files\\SeraAV\\seraupd.exe\nService Type:  user mode service\nService Start Type:  auto start\nService Account:  LocalSystem'),
    sys('ev-sys-6008-old', 6008, 'Error', '2003-10-29 07:58:11', 'EventLog', 'N/A', 'The previous system shutdown at 07:41:02 on 29/10/2003 was unexpected.'),
    sec('ev-sec-592-backup-last', 592, 'Audit Success', '2003-11-20 23:00:04', 'SYSTEM', 'Detailed Tracking', 'A new process has been created.', {
      'Process Name': 'C:\\WINDOWS\\system32\\ntbackup.exe',
      'Parent Process': 'C:\\WINDOWS\\system32\\svchost.exe',
      'Command Line': 'ntbackup.exe backup @C:\\Backup\\nightly.bks /n "Nightly" /m normal',
      'Logon ID': '(0x0,0x3E7)'
    }),
  );
  return out;
}

const STAFF = ['jlim', 'mchen', 'helpdesk', 'pnguyen'];

/** Seeded background: staff logons, a few failed passwords, Windows Time state changes, nightly backup failures. */
function noiseEvents(seed) {
  const random = createRandom(seed);
  const out = [];
  let n = 0;
  const id = prefix => `ev-noise-${prefix}-${String(++n).padStart(3, '0')}`;
  for (let day = 13; day <= 21; day++) {
    const date = `2003-11-${String(day).padStart(2, '0')}`;
    const weekend = day === 15 || day === 16;
    if (!weekend) {
      for (const user of STAFF.filter(() => random.chance(0.75))) {
        const wall = `${date} 0${random.int(8, 9)}:${String(random.int(0, 59)).padStart(2, '0')}:${String(random.int(0, 59)).padStart(2, '0')}`;
        out.push(sec(id('528'), 528, 'Audit Success', wall, `${DOMAIN}\\${user}`, 'Logon/Logoff', logonText(user, 2, '192.168.1.' + random.int(30, 60), true)));
      }
      if (random.chance(0.4)) {
        const user = random.pick(STAFF);
        out.push(sec(id('529'), 529, 'Audit Failure', `${date} 0${random.int(8, 9)}:${String(random.int(0, 59)).padStart(2, '0')}:${String(random.int(0, 59)).padStart(2, '0')}`, 'N/A', 'Logon/Logoff', logonText(user, 2, '192.168.1.' + random.int(30, 60), false)));
      }
    }
    if (day >= 13 && day <= 20) {
      // The scheduled backup after 12 Nov fails every night, and nobody is told.
      out.push(app(id('backup'), 8019, 'Error', `${date} 23:00:${String(random.int(10, 40)).padStart(2, '0')}`, 'NTBackup', 'N/A', 'The backup job "Nightly" could not be completed: the media in drive E: was not found.'));
    }
    if (random.chance(0.5)) {
      const wall = `${date} 06:${String(random.int(0, 59)).padStart(2, '0')}:${String(random.int(0, 59)).padStart(2, '0')}`;
      out.push(sys(id('7036'), 7036, 'Information', wall, SCM, 'N/A', 'The Windows Time service entered the running state.'));
    }
  }
  out.push(app(id('userenv'), 1000, 'Warning', '2003-11-17 08:41:03', 'Userenv', 'SYSTEM', 'The profile for SERASOFT\\mchen could not be loaded from the server and a local copy was used.'));
  return out;
}

/**
 * Build the event log for a seed, oldest first.
 * @param {{ seed?: number }} [options]
 */
export function buildEventLog({ seed = DEFAULT_SEED } = {}) {
  const all = [...storyEvents(), ...noiseEvents(seed)];
  const ids = new Set();
  for (const e of all) {
    if (ids.has(e.id)) throw new Error(`Duplicate event id ${e.id}`);
    ids.add(e.id);
  }
  return Object.freeze(all.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id)));
}

/** Rule lookups used by the HUD and the tests. The backdoor rules are listed here so a test can tie them to the story. */
export const BACKDOOR_RULE_IDS = Object.freeze(BACKDOOR_RULES.map(r => r.id));
