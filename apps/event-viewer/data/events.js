/**
 * PLACEHOLDER event log for the Event Viewer, enough to exercise the UI (sorting, filtering, pinning) and no
 * more. The real Stage 2 story logs are deferred: they come from the one shared story file (design.md rule 6),
 * which will replace `EVENTS` with generated rows of the same `EventRecord` shape (see core/event-model.js).
 *
 * Three minimal entries, one per channel, with distinct levels so the type icons, the level dropdown and the
 * per-channel counts are all observable. One carries Process Name / Parent Process / Command Line so the detail
 * view's structured-metadata rendering is exercised. Descriptions are explicitly marked as placeholders.
 */
import { at } from '../core/time.js';

/** Constants the shared story file will own later; kept here as the seam to fold in (design.md rule 6). */
export const STORY = Object.freeze({
  timezone: '+0700',
  computer: 'SERASOFT-WEB01',
  attackWindowStart: at('2003-11-21 02:10:00'),
  attackWindowEnd: at('2003-11-21 03:10:00')
});

const PLACEHOLDER = '(Placeholder event. Real Stage 2 logs are wired in later from the shared story fixtures.)';

/** @type {Array<import('../core/event-model.js').LEVELS>} minimal, one per channel */
export const EVENTS = [
  {
    id: 'ev-app-1',
    channel: 'Application',
    level: 'Warning',
    eventId: 1000,
    time: at('2003-11-21 02:12:03'),
    source: 'Userenv',
    user: 'SYSTEM',
    category: 'None',
    computer: STORY.computer,
    description: `${PLACEHOLDER}\n\nAn Application-channel warning used to verify list rendering and filtering.`
  },
  {
    id: 'ev-sec-1',
    channel: 'Security',
    level: 'Audit Success',
    eventId: 592,
    time: at('2003-11-21 02:16:20'),
    source: 'Security',
    user: 'SYSTEM',
    category: 'Detailed Tracking',
    computer: STORY.computer,
    description: `${PLACEHOLDER}\n\nA process-creation audit (Event ID 592). Used to verify the structured-metadata fields in the detail view and the "Pin to Timeline" action.`,
    data: {
      'Process Name': 'C:\\WINDOWS\\Temp\\wdog.exe',
      'Parent Process': 'C:\\WINDOWS\\system32\\cmd.exe',
      'Command Line': 'wdog.exe -install -q',
      'Logon ID': '(0x0,0x3E7)'
    }
  },
  {
    id: 'ev-sys-1',
    channel: 'System',
    level: 'Error',
    eventId: 6008,
    time: at('2003-11-21 03:05:40'),
    source: 'EventLog',
    user: 'N/A',
    category: 'None',
    computer: STORY.computer,
    description: `${PLACEHOLDER}\n\nA System-channel error used to verify sorting by Date & Time and by Event ID.`
  }
];

/**
 * Incident Timeline slots (6 by default; design.md "Incident Timeline slot count"): the five phases the plot
 * names plus an Execution slot for the 592 process-creation chain (plot 2.2). `expectedEventIds` is omitted on
 * purpose for now — any pinned event counts as valid until the story file supplies the real predicates.
 */
export const TIMELINE_SLOTS = [
  { id: 'initial-access', label: 'Initial Access', hint: 'First foothold (logon / exploit).' },
  { id: 'execution', label: 'Execution', hint: 'Payload run — process-creation chain.' },
  { id: 'persistence', label: 'Persistence', hint: 'Service, task or Run key installed.' },
  { id: 'account-creation', label: 'Account Creation', hint: 'Rogue account created or escalated.' },
  { id: 'defense-evasion', label: 'Defense Evasion', hint: 'Security services or shadow copies tampered.' },
  { id: 'wiper-shutdown', label: 'Wiper / Shutdown', hint: 'Destruction and the forced shutdown.' }
];
