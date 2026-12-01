import { customIcons } from '@win98/ui';

/**
 * Terminal launcher icon, 32x32 in the Win98/2000 SVG style (flat fills, 1px black outline): a black console
 * window with a title bar, a green `>_` prompt. Original artwork for this project.
 */
export const TERMINAL_ICON =
  '<rect x="2" y="4" width="28" height="24" fill="#000" stroke="#000"/>' +
  '<rect x="3" y="5" width="26" height="4" fill="#000080"/>' +
  '<rect x="3" y="9" width="26" height="18" fill="#000"/>' +
  '<path stroke="#00c000" stroke-width="2" fill="none" d="M6 14l4 3-4 3"/>' +
  '<path stroke="#00c000" stroke-width="2" d="M13 21h7"/>';

/** Register the icon so `sys.icon('terminal')` works in the title bar, taskbar, Start Menu and desktop. */
export function registerIcon() {
  customIcons.terminal = TERMINAL_ICON;
}
