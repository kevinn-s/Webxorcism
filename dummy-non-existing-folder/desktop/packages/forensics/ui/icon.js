import { customIcons } from '@win98/ui';

/**
 * Application icon in the Win98 32x32 SVG icon style (flat fills, 1px black outline).
 * Original artwork: a magnifying glass over a disk platter with an evidence tag, for a read-only disk examiner.
 */
export const FORENSICS_ICON =
  '<circle cx="14" cy="14" r="11" fill="#1a6b2f" stroke="#000"/>' +
  '<circle cx="14" cy="14" r="11" fill="none" stroke="#000"/>' +
  '<circle cx="14" cy="14" r="7" fill="#2fa94e" stroke="#0a3d18"/>' +
  '<circle cx="14" cy="14" r="2" fill="#dfeede" stroke="#0a3d18"/>' +
  '<path fill="#bfe6c6" opacity="0.7" d="M9 9q0-3 5-3z"/>' +
  '<path stroke="#000" stroke-width="3" d="m21.5 21.5 6 6"/>' +
  '<path stroke="#c0c0c0" stroke-width="1" d="m21.8 21.2 5.9 5.9"/>' +
  '<path fill="#ffd34d" stroke="#000" d="M20 2h9v7l-4-2-5 2z"/>';

/** Make `sys.icon('forensics')` work everywhere the host draws icons (title bar, taskbar, Start Menu, desktop). */
export function registerIcon() {
  customIcons.forensics = FORENSICS_ICON;
}
