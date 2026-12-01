/**
 * Event schema and pure query logic for the Event Viewer. DOM-free so it can be unit-tested without a browser.
 *
 * An EventRecord is the data contract the UI renders. The real Stage 2 logs (the shared story file, rule 6)
 * will produce an array of these; for now `data/events.js` ships a few placeholders. Shape:
 *
 *   {
 *     id: string,                 // stable unique id (used for selection and timeline pinning)
 *     channel: Channel,           // 'Application' | 'Security' | 'System'
 *     level: Level,               // see LEVELS below
 *     eventId: number,            // the classic Event ID (e.g. 592, 7045, 6008)
 *     time: number,               // epoch ms; always displayed in +0700
 *     source: string,             // event source / provider (e.g. 'Service Control Manager')
 *     user: string,               // account (e.g. 'SYSTEM', 'N/A', 'SERASOFT\\svc_sys')
 *     category?: string,          // classic Category field (optional)
 *     computer?: string,          // classic Computer field (optional)
 *     description: string,        // full, unwrapped description text
 *     data?: Record<string,string>// structured metadata (Process Name, Parent Process, Command Line, ...)
 *   }
 */

/** The three classic log channels. One is selected at a time in the left tree. */
export const CHANNELS = ['Application', 'Security', 'System'];

/** The event levels/types. Security entries use the two Audit levels; others use the Information triad. */
export const LEVELS = ['Information', 'Warning', 'Error', 'Audit Success', 'Audit Failure'];

/**
 * Per-level display metadata. `icon` is the key the UI's level-icon drawer understands; `short` is the
 * compact label used in tooltips and the type column's accessible name.
 */
export const LEVEL_META = {
  Information: { icon: 'information', short: 'Information', audit: false },
  Warning: { icon: 'warning', short: 'Warning', audit: false },
  Error: { icon: 'error', short: 'Error', audit: false },
  'Audit Success': { icon: 'audit-success', short: 'Audit Success', audit: true },
  'Audit Failure': { icon: 'audit-failure', short: 'Audit Failure', audit: true }
};

/** Everything a free-text search looks through: source, user, description, and every metadata value. */
export function searchableText(event) {
  const dataValues = event.data ? Object.entries(event.data).map(([k, v]) => `${k} ${v}`) : [];
  return [event.source, event.user, event.description, ...dataValues].join('\n').toLowerCase();
}

/**
 * Filter the event list for the list pane.
 * @param {Array<any>} events
 * @param {{ channel?: string, eventId?: string|number|null, level?: string, search?: string }} q
 */
export function filterEvents(events, { channel = null, eventId = null, level = 'All', search = '' } = {}) {
  const needle = String(search ?? '').trim().toLowerCase();
  const wantId = eventId === null || eventId === undefined || eventId === '' ? null : Number(eventId);
  return events.filter(event => {
    if (channel && event.channel !== channel) return false;
    if (wantId !== null && !Number.isNaN(wantId) && event.eventId !== wantId) return false;
    if (level && level !== 'All' && event.level !== level) return false;
    if (needle && !searchableText(event).includes(needle)) return false;
    return true;
  });
}

/** Count of events per channel, e.g. { Application: 1, Security: 1, System: 1 }. */
export function channelCounts(events) {
  const counts = { Application: 0, Security: 0, System: 0 };
  for (const event of events) if (event.channel in counts) counts[event.channel] += 1;
  return counts;
}
