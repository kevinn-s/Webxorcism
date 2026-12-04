import backdropUrl from '../assets/background/monitor_light_normal.jpg?url';
import normalWallpaperUrl from '../assets/sera_os_desktop_background/normal_mode.jpg?url';
import { applyCheckpointToDesktop, type DesktopLike } from './bridge/checkpoint-desktop';
import { applyWallpaperFor, type DesktopWithSettings } from './bridge/desktop-wallpaper';
import { startBackupDrive } from './bridge/backup-drive';
import { startHostsWatch } from './bridge/hosts-watch';
import { HOSTS_PATH } from './game/stage2/story';
import { registerIncidentReport } from './bridge/incident-report';
import { startCredWatch } from './bridge/cred-watch';
import { DISCOVERY } from './game/stage2/discoveries';
import { WEB_ROOT, webrootFixture } from './game/stage1/webroot';
import { backupSet } from './game/stage2/backup-set';
import { startFsWatch } from './bridge/fs-watch';
import { startNetpanelBridge, type PanelStore } from './bridge/netpanel';
import { createGameBridge, installGameBridge } from './bridge/game-bridge';
import { whenDesktopReady } from './bridge/host';
import { installTerminalCommands, setTerminalClock } from './bridge/terminal';
import { createBus } from './core/bus';
import { applyCheckpoint, resolveCheckpoint } from './core/checkpoint';
import type { SeraEvents } from './core/events';
import { defaultGameState, withPersisted, type GameState } from './core/game-state';
import { bindObjectives } from './core/objectives/bind';
import { bindAutosave, loadSave, type KeyValueStorage } from './core/save';
import { createSimKernel, hydrateSim } from './core/sim/kernel';
import { createStore } from './core/store';
import { CHECKPOINTS } from './game/checkpoints';
import { createBarkController } from './game/stage2/bark-runtime';
import { createCommandEnv } from './game/stage2/commands/env';
import { seedStage1Sim } from './game/stage1/sim-seed';
import { startSiteWatch } from './bridge/site-renderer';
import { installWebsite } from './bridge/website';
import { startFreezeWatch } from './game/stage1/freeze-start';
import { STORY_START, storyNow } from './game/stage1/clock';
import { startHaunting, type HauntingHandle } from './game/stage1/haunting-start';
import { startBoot, type BootHandle } from './game/boot/boot-start';
import { startHud } from './game/stage2/hud-start';
import { GAME_OBJECTIVES, WATCHED_PATHS } from './game/objectives';
import { STAGE2_RULES } from './game/stage2/rules';
import { seedStage2Sim } from './game/stage2/sim-seed';
import { SITE as STORY_SITE, STORY } from './game/stage2/story';
import type { HudHandle } from './hud/hud';
import { playIntro, skipIntro } from './scene/intro';
import { mountScene } from './scene/scene';
import { deleteIndexedDb, planBoot, showStageError, VOLUME_DB } from './scene/stage';
import './styles/main.css';

const brandLogos = import.meta.glob('../assets/branding/sera_logo.*', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const browserIcons = import.meta.glob('../assets/branding/browser_icon.*', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** localStorage, or null when the browser refuses it (private mode, disabled storage). */
function safeStorage(): (KeyValueStorage & { removeItem(key: string): void }) | null {
  try {
    const s = window.localStorage;
    const probe = 'webxorcism:probe';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** Stage jumps work in development builds only (Core Req 13.5, rule 5). */
const STAGES_ENABLED = import.meta.env.DEV || import.meta.env.VITE_ENABLE_STAGES === '1';

async function boot(): Promise<void> {
  const log = { warn: (message: string, detail?: unknown) => console.warn(message, detail ?? '') };
  const storage = safeStorage();

  const plan = await planBoot({
    search: window.location.search,
    enabled: STAGES_ENABLED,
    list: CHECKPOINTS,
    storage,
    deleteDatabase: (name) => deleteIndexedDb(name),
  });
  if (!plan.ok) {
    skipIntro();
    showStageError(plan.error, CHECKPOINTS);
    return;
  }
  const { stage, saveKey, volumeDb } = plan.value;
  let checkpoint = plan.value.checkpoint;
  // The title sequence runs before the scene mounts; stage jumps go straight to their checkpoint.
  if (stage) skipIntro();
  else await playIntro({ reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches });

  // The story seed regenerates the sim; a save or checkpoint adds only the actions applied to it (Core Req 14.4, 14.6).
  // A normal run and a jump into Stage 1 start from the machine before the wipe; a jump into Stage 2 starts from its seed.
  const stageOrder = checkpoint ? (CHECKPOINTS.find((c) => c.id === checkpoint!.id)?.order ?? 100) : 0;
  const baseline = !checkpoint || (stageOrder > 0 && stageOrder < 100) ? seedStage1Sim() : seedStage2Sim();
  let initial: GameState = { ...defaultGameState(), sim: baseline };
  if (checkpoint) initial = applyCheckpoint(initial, checkpoint, { baseline, rules: STAGE2_RULES });
  else {
    const saved = loadSave(storage, saveKey, log);
    if (saved) initial = hydrateSim(withPersisted(initial, saved.state), baseline, STAGE2_RULES);
    else {
      // A new game: the machine as the first objective finds it, with the web root and the intruder's files on disk.
      const start = resolveCheckpoint(CHECKPOINTS, 's1-start');
      if (start.ok) {
        checkpoint = start.value;
        initial = applyCheckpoint(initial, start.value, { baseline, rules: STAGE2_RULES });
      }
    }
  }

  // State is always deep-frozen: sys.game hands slices to code in another realm, which must not mutate them.
  const store = createStore<GameState>(initial, { freeze: true });
  const bus = createBus<SeraEvents>();
  const autosave = bindAutosave(store, storage, {
    key: saveKey,
    now: () => Date.now(),
    timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
    log,
  });
  window.addEventListener('pagehide', () => autosave.flush());

  const sim = createSimKernel({ store, bus, rules: STAGE2_RULES });
  const bridge = createGameBridge({ store, bus, now: () => Date.now(), examiner: STORY.examiner, sim });
  // Objectives progress from game state alone: after every update the engine latches finished items and moves on.
  bindObjectives(store, GAME_OBJECTIVES, CHECKPOINTS, { onError: (itemId, e) => console.warn(`Objective item ${itemId} failed`, e) });

  // HUD clock. Stage mode can move it forward (`__webxorcism.time.advance`) so checks need not wait out a narration.
  let hudTimeOffset = 0;
  const hudNow = () => Date.now() + hudTimeOffset;
  const barks = createBarkController({ bus, store, now: hudNow });
  let hud: HudHandle | null = null;
  let haunting: HauntingHandle | null = null;
  let boot: BootHandle | null = null;

  // Test hook for stage scenarios (rule 6). It never exists outside stage mode.
  const hook = stage
    ? {
      store,
      bus,
      sim,
      time: { advance: (ms: number) => void (hudTimeOffset += ms) },
      hud: () => hud,
      haunting: () => haunting,
      boot: () => boot,
      applied: null as null | { id: string; problems: string[] },
      checkpoints: { list: CHECKPOINTS, resolve: (id: string) => resolveCheckpoint(CHECKPOINTS, id) },
    }
    : null;
  if (hook) Object.defineProperty(window, '__webxorcism', { value: hook, configurable: true });

  const desktopUrl = new URL(`${import.meta.env.BASE_URL}desktop/index.html`, window.location.href);
  // The system logo is the author's: any `assets/branding/sera_logo.*` replaces the stock flag everywhere the desktop draws it.
  const logoUrl = Object.values(brandLogos)[0];
  if (logoUrl) desktopUrl.searchParams.set('logo', logoUrl);
  const browserIconUrl = Object.values(browserIcons)[0];
  if (browserIconUrl) desktopUrl.searchParams.set('browserIcon', browserIconUrl);
  if (volumeDb !== VOLUME_DB) desktopUrl.searchParams.set('db', volumeDb);
  const scene = mountScene({ backdropUrl, desktopUrl: desktopUrl.pathname + desktopUrl.search });

  // The desktop document can be loaded again (the Safe Mode boot reloads it), so code that outlives one load reads
  // the current host from here, and one-time work is guarded.
  let desktopSys: Record<string, unknown> | null = null;
  let checkpointApplied = false;
  let wallpaperBound = false;
  const reloadDesktop = async () => {
    try {
      await (desktopSys?.vfs as { flush?: () => Promise<void> } | undefined)?.flush?.();
    } catch (e) {
      console.warn('The disk could not be saved before the desktop reloaded.', e);
    }
    scene.osFrame.contentWindow?.location.reload();
  };

  whenDesktopReady(scene.osFrame, (sys) => {
    desktopSys = sys;
    // Opening the Browser goes straight to the company's site.
    (sys.settings as { set?: (key: string, value: unknown) => void } | undefined)?.set?.('homepage', STORY_SITE);
    installGameBridge(sys, bridge);
    const commandEnv = createCommandEnv({ store, kernel: sim, rules: STAGE2_RULES, dispatch: (a) => bridge.dispatch(a) });
    if (!installTerminalCommands(sys, commandEnv)) console.warn('The Terminal is not registered: the Stage 2 commands were not installed.');
    // Safe Mode has a black desktop; the picture comes back with the next normal boot.
    const bootModeOf = () => store.getState().sim.bootMode;
    let shownMode = bootModeOf();
    if (!wallpaperBound) {
      wallpaperBound = true;
      store.subscribe(() => {
        const mode = bootModeOf();
        if (mode === shownMode || !desktopSys) return;
        shownMode = mode;
        applyWallpaperFor(desktopSys as DesktopWithSettings, mode, normalWallpaperUrl, window.location.href);
      });
    }
    if (!applyWallpaperFor(sys as DesktopWithSettings, shownMode, normalWallpaperUrl, window.location.href)) {
      console.warn('Desktop wallpaper not applied: the desktop exposes no settings store.');
    }
    const failed = Array.isArray(sys.errors)
      ? (sys.errors as { module?: unknown }[]).map((e) => String(e.module ?? '')).filter(Boolean)
      : [];
    store.update((s) => ({ ...s, host: { ready: true, packagesFailed: failed } }));
    // Objectives read the disk and the network through the game state; these bridges keep it current.
    startFsWatch({ vfs: sys.vfs as never, store, paths: WATCHED_PATHS });
    startBackupDrive({ vfs: sys.vfs as never, kernel: sim, files: backupSet });
    startHostsWatch({ vfs: sys.vfs as never, kernel: sim, path: `C:${HOSTS_PATH.replace(/^C:/i, '')}` });
    const wpConfig = `${WEB_ROOT}/wp-config.php`;
    startCredWatch({
      vfs: sys.vfs as never,
      path: `C:${wpConfig}`,
      original: webrootFixture().files[wpConfig] ?? '',
      onRotated: () => void bridge.dispatch({ t: 'discover', id: DISCOVERY.wpKeysRotated, via: 'notepad:wp-config' }),
    });
    const netpanel = sys.netpanel as { store?: PanelStore } | undefined;
    if (netpanel?.store) startNetpanelBridge({ panel: netpanel.store, store, kernel: sim });
    else console.warn('The Network & Firewall panel is not registered: it will not follow the game.');
    bus.emit('host:ready', { packagesFailed: failed });
    // The HUD starts with the desktop, so the first narration plays when the player can see the machine.
    if (!hud) hud = startHud({ store, barks, now: hudNow });
    // The Terminal and the file dates use story time (about 14:00 on 21 Nov 2003), running from the page start.
    const pageStart = Date.now();
    setTerminalClock(sys, () => storyNow(STORY_START, Date.now() - pageStart));
    // Plot step 13: whether the web root still depends on the plugin. Stage 1 only.
    if (store.getState().flags['stage1:complete'] !== true) {
      startSiteWatch({
        vfs: sys.vfs as never,
        onStatus: (status) =>
          store.update((s) => (s.flags['stage1:features-disabled'] === status.featuresDisabled ? s : { ...s, flags: { ...s.flags, 'stage1:features-disabled': status.featuresDisabled } })),
      });
    }
    // The construction company's site in the Browser, at the story's address. It is served next to the desktop.
    // After the recovery the site answers on every page; visiting the home page and the pages that failed on the first
    // day, with the web server running, is the check that closes the incident (item cl-2).
    const visited = new Set<string>();
    const website = installWebsite({
      sys: sys as never,
      store,
      siteBase: new URL('site/', scene.osFrame.contentDocument?.baseURI ?? desktopUrl.href).href,
      recovered: () => {
        const s = store.getState();
        return s.game.objectives.done['s2-recover'] === true && s.sim.services.some((x) => x.name.toLowerCase() === 'apache2' && x.running);
      },
      onRecoveredPage: (page) => {
        visited.add(page);
        if (['index', 'about', 'blog', 'contact'].every((p) => visited.has(p))) void bridge.dispatch({ t: 'discover', id: DISCOVERY.siteVerified, via: 'browser:site' });
      },
    });
    registerIncidentReport(sys as never, bridge);
    // The Browser hangs a few seconds after it shows the cursed main page.
    startFreezeWatch({
      sys: sys as never,
      store,
      timers: { set: (fn, ms) => window.setTimeout(fn, ms), clear: (h) => window.clearTimeout(h as number) },
      isHorrorPage: (url) => website.isHorror(url),
    });
    // The haunting (Stage 1 climax). It waits for the malware's first reply and stays inert once Stage 1 is over.
    const screenEl = document.getElementById('screen');
    if (!haunting && screenEl) {
      haunting = startHaunting({
        store,
        bus,
        kernel: sim,
        now: hudNow,
        sys: sys as never,
        osFrame: scene.osFrame,
        screen: screenEl,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    }
    // The Stage 2 boot loop: after Stage 1, until the machine is up in Safe Mode.
    if (!boot && screenEl) boot = startBoot({ store, kernel: sim, now: hudNow, screen: screenEl, osFrame: scene.osFrame, reloadDesktop: () => void reloadDesktop() });
    if (checkpoint && !checkpointApplied) {
      checkpointApplied = true;
      void applyCheckpointToDesktop(sys as unknown as DesktopLike, checkpoint).then((problems) => {
        if (problems.length) console.warn(`Checkpoint ${checkpoint.id} applied with problems:`, problems);
        if (hook) hook.applied = { id: checkpoint.id, problems };
        bus.emit('checkpoint:applied', { id: checkpoint.id, problems });
      });
    }
  });
}

void boot();
