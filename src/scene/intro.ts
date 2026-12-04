/**
 * Title sequence shown before the monitor scene: a short CRT switch-on glitch, then the title screen with its
 * "press any key" prompt. The markup lives in index.html so the browser fetches the images and the clip early.
 *
 * The clip is the switch-off in assets/intro/glitch_screen_effect.mp4, reversed, played at 1.5x and without
 * audio (browsers refuse to autoplay sound before the first input). Regenerate it with:
 *   ffmpeg -i assets/intro/glitch_screen_effect.mp4 -an -vf "reverse,setpts=(PTS-STARTPTS)/1.5,scale=1280:720" \
 *     -r 37.5 -c:v libx264 -pix_fmt yuv420p -crf 30 -preset slow -movflags +faststart assets/intro/glitch_screen_on.mp4
 */

/** Longest the glitch may hold the screen, in case the clip stalls while loading. */
const GLITCH_MAX_MS = 2500;
/** Matches the fade-out duration of #intro.is-leaving in main.css. */
const LEAVE_MS = 350;

/** Keys that should keep their browser meaning instead of starting the game. */
function ignoredKey(e: KeyboardEvent): boolean {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return true;
  if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Tab'].includes(e.key)) return true;
  return /^F\d{1,2}$/.test(e.key);
}

/** Remove the intro without playing it (stage jumps, boot errors). */
export function skipIntro(): void {
  document.getElementById('intro')?.remove();
}

/**
 * Play the intro. Resolves when the player presses a key, clicks or taps on the title screen; the intro then
 * fades out over whatever mounts next. Input during the glitch skips straight to the title screen.
 */
export function playIntro(opts: { reducedMotion: boolean }): Promise<void> {
  const root = document.getElementById('intro');
  const video = document.getElementById('intro-glitch') as HTMLVideoElement | null;
  const start = document.getElementById('intro-start');
  if (!root || !video || !start) return Promise.resolve();

  return new Promise((resolve) => {
    let phase: 'glitch' | 'title' | 'done' = 'glitch';
    let timer = 0;

    const showTitle = (): void => {
      if (phase !== 'glitch') return;
      phase = 'title';
      window.clearTimeout(timer);
      video.pause();
      video.remove();
      root.classList.add('is-title');
    };

    const finish = (): void => {
      if (phase === 'done') return;
      phase = 'done';
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerdown', onPointer);
      start.removeEventListener('click', finish);
      root.classList.add('is-leaving');
      window.setTimeout(() => root.remove(), opts.reducedMotion ? 0 : LEAVE_MS);
      resolve();
    };

    const advance = (): void => (phase === 'glitch' ? showTitle() : finish());

    function onKey(e: KeyboardEvent): void {
      if (ignoredKey(e)) return;
      e.preventDefault();
      advance();
    }
    function onPointer(e: PointerEvent): void {
      if (e.button !== 0) return;
      // The button's own click handler covers presses on it; this covers taps anywhere else on the screen.
      if (phase === 'title' && start!.contains(e.target as Node)) return;
      advance();
    }

    window.addEventListener('keydown', onKey, true);
    root.addEventListener('pointerdown', onPointer);
    start.addEventListener('click', finish);

    // The glitch is a white flash, so it is skipped for players who ask for reduced motion.
    if (opts.reducedMotion) {
      showTitle();
      return;
    }
    video.addEventListener('ended', showTitle, { once: true });
    video.addEventListener('error', showTitle, { once: true });
    timer = window.setTimeout(showTitle, GLITCH_MAX_MS);
    video.play().catch(showTitle);
  });
}
