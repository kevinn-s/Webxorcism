import { customIcons } from '@win98/ui';

/**
 * Application icon in the Win98/2000 32x32 SVG icon style (flat fills, 1px black outline).
 * Original artwork: an event-log sheet with three level dots (information/warning/error) and a magnifier,
 * reading as a classic Event Viewer.
 */
export const EVENT_VIEWER_ICON =
  '<path fill="#fff" stroke="#000" d="M6 2h14l6 6v22H6z"/>' +
  '<path fill="#c0c0c0" stroke="#000" d="M20 2v6h6z"/>' +
  '<circle cx="10" cy="12" r="1.6" fill="#1060c0" stroke="#000"/>' +
  '<path fill="#ffd400" stroke="#000" d="M9 16.5 11 20H7z"/>' +
  '<circle cx="10" cy="24" r="1.6" fill="#d01000" stroke="#000"/>' +
  '<path stroke="#808080" d="M14 12h8M14 18h8M14 24h5"/>' +
  '<circle cx="21" cy="22" r="5" fill="#bfe0ff" stroke="#000"/>' +
  '<path fill="#fff" opacity="0.6" d="M18 20q0-2 3-2z"/>' +
  '<path stroke="#000" stroke-width="2.5" d="m24.6 25.6 5 5"/>';

/** The classic "log" icon shown next to each channel in the left tree. */
export const EV_LOG_ICON =
  '<path fill="#c0c0c0" stroke="#000" d="M5 3h18a3 3 0 0 1 3 3v23H8a3 3 0 0 1-3-3z"/>' +
  '<path fill="#fff" stroke="#000" d="M9 3h17v20H9z"/>' +
  '<path stroke="#000080" d="M12 8h11M12 12h11M12 16h8"/>' +
  '<path fill="#1084d0" stroke="#000" d="M5 3h4v26a3 3 0 0 1-3-3z"/>';

/**
 * Small 16x16 retro event-level icons, drawn inline (not registered globally) so the list and detail view can
 * render them per row. Keyed by `LEVEL_META[level].icon` from core/event-model.js.
 */
const LEVEL_SVG = {
  // Information: blue circle with a white "i".
  information:
    '<circle cx="8" cy="8" r="7" fill="#1060c0" stroke="#000"/>' +
    '<circle cx="8" cy="4.3" r="1.2" fill="#fff"/>' +
    '<rect x="6.9" y="6.2" width="2.2" height="6" rx="0.4" fill="#fff"/>',
  // Warning: yellow triangle with a black "!".
  warning:
    '<path d="M8 1.2 15 14.5H1z" fill="#ffd400" stroke="#000" stroke-linejoin="round"/>' +
    '<rect x="7.2" y="6" width="1.6" height="4.6" fill="#000"/>' +
    '<rect x="7.2" y="11.4" width="1.6" height="1.6" fill="#000"/>',
  // Error: red circle with a white "x".
  error:
    '<circle cx="8" cy="8" r="7" fill="#d01000" stroke="#000"/>' +
    '<path stroke="#fff" stroke-width="2" stroke-linecap="round" d="m5 5 6 6M11 5l-6 6"/>',
  // Audit Success: a gold key (classic success-audit glyph).
  'audit-success':
    '<circle cx="5.5" cy="8" r="3.5" fill="#ffd34d" stroke="#000"/>' +
    '<circle cx="5.5" cy="8" r="1.1" fill="#8a5a00"/>' +
    '<path fill="#ffd34d" stroke="#000" d="M9 7h6v2h-2v2h-2V9H9z"/>',
  // Audit Failure: a grey padlock (classic failure-audit glyph).
  'audit-failure':
    '<path fill="none" stroke="#000" stroke-width="1.6" d="M5 8V6a3 3 0 0 1 6 0v2"/>' +
    '<rect x="3.5" y="8" width="9" height="6.5" rx="1" fill="#9aa0a6" stroke="#000"/>' +
    '<rect x="7.2" y="10" width="1.6" height="3" rx="0.4" fill="#000"/>'
};

/** An `<svg>` string for a level icon, for use with the DOM helper's `innerHTML`. */
export function levelIcon(iconKey, size = 16) {
  const body = LEVEL_SVG[iconKey] ?? LEVEL_SVG.information;
  return `<svg class="ev-level-svg" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="geometricPrecision">${body}</svg>`;
}

/** Register the launcher and channel icons so `sys.icon('event-viewer')` / `sys.icon('evlog')` work everywhere. */
export function registerIcon() {
  customIcons['event-viewer'] = EVENT_VIEWER_ICON;
  customIcons.evlog = EV_LOG_ICON;
}
