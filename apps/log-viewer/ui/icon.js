import { customIcons } from '@win98/ui';

/**
 * Application icon in the Win98 32x32 SVG icon style (flat fills, 1px black outline).
 * Original artwork: a lined document (the log file) under a magnifying glass, for a log viewer.
 */
export const LOG_VIEWER_ICON =
  '<path fill="#fff" stroke="#000" d="M6 2h14l6 6v22H6z"/>' +
  '<path fill="#c0c0c0" stroke="#000" d="M20 2v6h6z"/>' +
  '<path stroke="#008000" d="M9 12h11"/>' +
  '<path stroke="#808080" d="M9 15h13M9 18h13M9 21h9"/>' +
  '<path stroke="#c00000" d="M9 24h7"/>' +
  '<circle cx="20" cy="21" r="6.5" fill="#80ffff" stroke="#000" stroke-width="2"/>' +
  '<path fill="#fff" opacity="0.6" d="M17 18q0-2 3-2z"/>' +
  '<path stroke="#000" stroke-width="3" d="m24.6 25.6 5.2 5.2"/>' +
  '<path stroke="#ffff00" d="m24.9 25.3 4.9 4.9"/>';

/** Make `sys.icon('logviewer')` work everywhere the host draws icons (title bar, taskbar, Start Menu, desktop). */
export function registerIcon() {
  customIcons.logviewer = LOG_VIEWER_ICON;
}
