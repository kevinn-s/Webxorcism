/**
 * The checkpoint list (Core design "Checkpoints"; webxorcism-stage2 Req 12).
 *
 * Order values: `desktop` is 0, Stage 1 uses 1 to 99 (the haunting so far: `s1-freeze` to `s1-lockout`), Stage 2
 * starts at 100 in steps of 10. A jump to a Stage 1 checkpoint starts from `seedStage1Sim`; a jump to a Stage 2 one
 * from `seedStage2Sim`. The Stage 1 checkpoints add no sim actions, so the same list serves both: where a
 * checkpoint needs sim state (the damage at the lockout) the haunting runtime applies it when it resumes.
 * One checkpoint per Stage 2 objective, with the objective id as the checkpoint id. Playable Stage 2 starts at
 * `s2-safe-mode`; `s2-isolate` exists so the objective engine can `reach` it, and carries the end-of-Stage-1
 * facts so every later checkpoint inherits them.
 *
 * The facts are flags for now. Increment 4 seeds the sim from them (boot mode, LAN, accounts) and adds the
 * planted files once the story file names them (stage2 design open items 3 and 7).
 */
import { BINARIES, HOSTS_PATH, SITE, poisonedHostsText } from '../../apps/story/index.js';
import type { CheckpointDef } from '../core/checkpoint';
import { BACKDOOR, GALLERY_TEMPLATE, GALLERY_TEMPLATE_BODY, PLUGIN_DIR, PLUGIN_FILE, WEBSHELL_RECENT, WEBSHELL_STOMPED, webrootFixture, webrootPaths } from './stage1/webroot';

/** Volume path form of a story path: `C:/SERA/Temp/wdog.exe` becomes `/SERA/Temp/wdog.exe`. */
const posixOf = (volumePath: string) => volumePath.replace(/^C:/i, '');

/** The files the intruder left on disk, written by the stage jump through PosixFs (stage2 content.md "Story facts"). */
const MALWARE_FILES: Record<string, string> = {
  ...Object.fromEntries(BINARIES.map((b) => [posixOf(b.path), b.content])),
  [posixOf(HOSTS_PATH)]: poisonedHostsText(),
};

/** The save flag of the haunting runtime (`src/game/stage1/haunting-runtime.ts`): how far the sequence got. */
const HAUNTING = 'stage1:haunting';

/** The Stage 1 web root: WordPress, the plugin, the backdoor and the webshells, with their dates (`webroot.ts`). */
const WEB = webrootFixture();

/** The facts at the end of Stage 1. The haunting sets them when it finishes; `s2-isolate` starts from them. */
export const END_OF_STAGE1_FLAGS = {
  'stage1:complete': true,
  'stage1:malware-planted': true,
  // Stage 1 open items carried into Stage 2 (game-plot.md), still open here.
  'stage1:rogue-wp-admin': true,
  'stage1:edited-post': true,
  'stage1:backup-db-account': true,
  'stage1:db-password-rotated': false,
  'stage1:backup-restored': false,
  [HAUNTING]: 'done',
} as const;

export const CHECKPOINTS: readonly CheckpointDef[] = [
  {
    id: 'desktop',
    order: 0,
    title: 'Desktop',
    summary: 'M1 state: default backdrop, no flags, no files, no windows open.',
  },
  {
    id: 's1-start',
    order: 5,
    title: 'A new game',
    summary: 'Stage 1 start: the machine runs with the malware planted and the site down. The first objective is open.',
    files: { ...MALWARE_FILES, ...WEB.files },
    times: WEB.times,
  },
  // A checkpoint is the state after its objective (core/objectives/engine.ts), so each Stage 1 objective reaches one.
  {
    id: 's1-freeze',
    order: 10,
    title: 'The page that hangs',
    summary: 'Stage 1 objective 1 done: the site was opened. Opens on the desktop with the Browser available.',
    // The Browser opens on the construction company's site, before the turn (plot step 2).
    open: [{ appId: 'internet', args: { url: SITE } }],
  },
  {
    id: 's1-contain',
    order: 12,
    title: 'Cut it off',
    summary: 'Plot step 3 done: the server is cut off from the network and the web server still runs.',
  },
  { id: 's1-logs', order: 14, title: 'Read the access log', summary: 'Plot steps 4 to 8 done: the leak, the commands and the rogue login are flagged.' },
  {
    id: 's1-plugin',
    order: 16,
    title: 'Close the hole',
    summary: 'Plot steps 9 to 13 done: the plugin and the backdoor are gone and no page calls the plugin.',
    files: { [GALLERY_TEMPLATE]: GALLERY_TEMPLATE_BODY.replace(/^<\?php echo do_shortcode.*\n/m, '') },
    removed: [PLUGIN_FILE, `${PLUGIN_DIR}/readme.txt`, BACKDOOR],
    flags: { 'stage1:features-disabled': true },
  },
  { id: 's1-database', order: 18, title: 'Look at the database', summary: 'Plot steps 14 to 16 done: users, posts and accounts were read.' },
  {
    id: 's1-haunting',
    order: 20,
    title: 'The folder that will not go',
    summary: 'Plot steps 17 and 18 done, step 19 next: the web server can be stopped and the web folder cannot be removed while the helper runs.',
    removed: [WEBSHELL_RECENT, WEBSHELL_STOMPED],
  },
  {
    id: 's1-climax',
    order: 30,
    title: 'More of me',
    summary: 'Plot step 24: the helper multiplies, pop-ups flood in, the screen distorts. Starts the climax.',
    flags: { [HAUNTING]: 'climax' },
  },
  {
    id: 's1-lockout',
    order: 40,
    title: 'Hold to shut down',
    summary: 'Plot steps 25 and 26: Start and Shutdown are gone, the desktop is wiped and input is dead. Hold the key, or wait 60 seconds.',
    flags: { [HAUNTING]: 'lockout' },
  },
  {
    id: 's1-complete',
    order: 50,
    title: 'The power goes out',
    summary: 'Plot step 26 done: Stage 1 is over, the web root is gone from the disk.',
    flags: { ...END_OF_STAGE1_FLAGS },
    removed: webrootPaths(),
  },
  {
    id: 's2-isolate',
    order: 100,
    title: 'Isolate the server',
    summary: 'Stage 2 Phase 1: end of Stage 1 (malware planted, open items open), the machine off with the LAN cable in. The boot loop starts.',
    flags: { ...END_OF_STAGE1_FLAGS },
    // The Stage 1 web root is not part of Stage 2's disk.
    removed: webrootPaths(),
    // The end of Stage 1: the machine is off and the LAN cable is still in. The boot loop starts here.
  },
  {
    id: 's2-safe-mode',
    order: 110,
    title: 'Get the machine to boot',
    summary: 'Stage 2 playable start: booted into Safe Mode, no autostart running, nothing investigated yet.',
    // What the boot loop does: LAN out, power on (it hangs), hold the power button, power on again, F8, Safe Mode.
    sim: [{ t: 'net/set-lan', plugged: false }, { t: 'power/on' }, { t: 'power/off' }, { t: 'power/on' }, { t: 'boot', mode: 'safe' }],
  },
  { id: 's2-timeline', order: 120, title: 'Rebuild what happened', summary: 'Phase 2.1 done: the six timeline slots hold the expected events.' },
  { id: 's2-origin', order: 130, title: 'Find where the malware came from', summary: 'Phase 2.2 done: stager read and payload MZ confirmed, both tagged Evidence.' },
  { id: 's2-persistence', order: 140, title: 'Find everything that brings it back', summary: 'Phase 2.3 done: every autostart, account, hosts entry and backdoor port discovered.' },
  { id: 's2-salvage', order: 150, title: 'Save the last 9 days of work', summary: 'Phase 2.4 done: salvage tagged, planted files in custody, clean photos staged.' },
  { id: 's2-eradicate', order: 160, title: 'Remove it for good', summary: 'Phase 3 eradication done: samples kept, persistence and binaries removed, macro documents quarantined.' },
  { id: 's2-restore', order: 170, title: 'Bring the data back', summary: 'Phase 3 restore done: backup verified, export written, disk repaired, clean backup restored.' },
  { id: 's2-recover', order: 180, title: 'Lock the doors', summary: 'Phase 4 done: data reintegrated, database clean, credentials rotated, netstat clean.' },
  { id: 's2-close', order: 190, title: 'Close the incident', summary: 'Phase 5 done: report submitted and the site verified clean.' },
];
