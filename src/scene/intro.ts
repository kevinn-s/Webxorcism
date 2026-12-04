/**
 * Title sequence shown before the monitor scene: the title screen with its "press any key" prompt. The markup lives
 * in index.html so the browser fetches the images early. The CRT glitch clip is no longer played.
 */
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
 * Show the title screen. Resolves when the player presses a key, clicks or taps. The glitch video is no longer
 * played: every load goes straight to the title, and the intro then fades out over whatever mounts next.
 */
export function playIntro(_opts: { reducedMotion: boolean }): Promise<void> {
  const root = document.getElementById('intro');
  const start = document.getElementById('intro-start');
  if (!root || !start) return Promise.resolve();

  return new Promise((resolve) => {
    let done = false;

    const finish = (): void => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      root.removeEventListener('pointerdown', onPointer);
      start.removeEventListener('click', finish);
      root.classList.add('is-leaving');
      window.setTimeout(() => root.remove(), LEAVE_MS);
      resolve();
    };

    function onKey(e: KeyboardEvent): void {
      if (ignoredKey(e)) return;
      e.preventDefault();
      finish();
    }
    function onPointer(e: PointerEvent): void {
      if (e.button !== 0) return;
      // The button's own click handler covers presses on it; this covers taps anywhere else on the screen.
      if (start!.contains(e.target as Node)) return;
      finish();
    }

    window.addEventListener('keydown', onKey, true);
    root.addEventListener('pointerdown', onPointer);
    start.addEventListener('click', finish);
    root.classList.add('is-title');
  });
}
