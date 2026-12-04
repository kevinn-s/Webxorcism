/**
 * Event data for the Event Viewer: the story's event log and the six Incident Timeline slots. The slot ids are the
 * ones the story's `TIMELINE_EXPECTED` answers, so a pin in the app and the game's judgement name the same slot.
 */
import { ATTACK_WINDOW, COMPUTER, TIMEZONE, buildEventLog } from '../../story/index.js';

/** The shared story file owns these values (Core Req 14.6); this view keeps the names the viewer already uses. */
export const STORY = Object.freeze({
  timezone: TIMEZONE,
  computer: COMPUTER,
  attackWindowStart: ATTACK_WINDOW.start,
  attackWindowEnd: ATTACK_WINDOW.end
});

/** The event log of the night, built from the shared story file (Core Req 14.6): the same records `sim.eventLogs` holds. */
export const EVENTS = buildEventLog();
/**
 * Incident Timeline slots (6 by default; design.md "Incident Timeline slot count"): the five phases the plot
 * names plus an Execution slot for the 592 process-creation chain (plot 2.2). `expectedEventIds` stays omitted:
 * the app accepts any pin, and the game (not the app) judges which record is right.
 */
export const TIMELINE_SLOTS = [
  { id: 'initial-access', label: 'Initial Access', hint: 'First foothold (logon / exploit).' },
  { id: 'execution', label: 'Execution', hint: 'Payload run — process-creation chain.' },
  { id: 'persistence', label: 'Persistence', hint: 'Service, task or Run key installed.' },
  { id: 'account-creation', label: 'Account Creation', hint: 'Rogue account created or escalated.' },
  { id: 'defense-evasion', label: 'Defense Evasion', hint: 'Security services or shadow copies tampered.' },
  { id: 'wiper-shutdown', label: 'Wiper / Shutdown', hint: 'Destruction and the forced shutdown.' }
];
