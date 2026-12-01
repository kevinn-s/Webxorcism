import { customIcons } from '@win98/ui';

/**
 * Application icon in the Win98 32x32 SVG icon style (flat fills, 1px black outline).
 * Original artwork: a shield with a magnifying glass, for a search-and-defend console.
 */
export const SENTINEL_ICON =
  '<path fill="#000080" stroke="#000" d="M16 2 4 6v9c0 7 5 12 12 15 7-3 12-8 12-15V6z"/>' +
  '<path fill="#1084d0" d="M16 4.5 6.5 7.7V15c0 5.5 3.8 9.6 9.5 12.3V4.5z"/>' +
  '<circle cx="15" cy="14" r="5.5" fill="#fff" stroke="#000"/>' +
  '<circle cx="15" cy="14" r="2" fill="#c0c0c0" stroke="#808080"/>' +
  '<path stroke="#000" stroke-width="3" d="m19.5 18.5 5 5"/>' +
  '<path stroke="#ffff00" stroke-width="1" d="m19.8 18.2 4.7 4.7"/>';

/** Make `sys.icon('sentinel')` work everywhere the host draws icons (title bar, taskbar, Start Menu, desktop). */
export function registerIcon() {
  customIcons.sentinel = SENTINEL_ICON;
}
