/**
 * Which files the Phase 2.4 and Phase 3 objectives talk about, derived from the evidence image
 * (apps/forensics/data/evidence.js) so the sets follow the data.
 *
 * - `PLANTED`: files the attacker put on the disk. They must be set aside, never restored.
 * - `TRAP_DOCUMENTS`: legitimate-looking documents with a macro appended after the cutoff. They belong to the
 *   salvage set (a player tags them Restore) and are caught in Phase 3 (decision 16).
 * - `REQUIRED`: every file the business needs back: active files modified 13 to 21 Nov, plus the deleted
 *   business files, minus the planted ones and the one deleted file kept as evidence.
 */
import { EVIDENCE, STORY } from '../../../apps/forensics/data/evidence.js';
import { toPosix } from '../../../apps/terminal/core/posix-path.js';
import { BINARIES } from './story';

interface EvidenceFile {
  id: string;
  name: string;
  dir: string;
  status: 'active' | 'deleted';
  modified: number;
}
const files = EVIDENCE as EvidenceFile[];
const byId = new Map(files.map((f) => [f.id, f]));

export const PLANTED: readonly string[] = Object.freeze([
  'up-header', // header_bg.png, an executable under an image name
  'up-avatar', // avatar.jpg.php, a webshell
  'pic-0735', // IMG_0735.JPG, an executable under a photo name
  'doc-structural', // Structural Safety Audit.doc, a timestomped executable
  ...(BINARIES as readonly { id: string }[]).map((b) => b.id), // stager, payload, wdog, apache_helper
]);

export const TRAP_DOCUMENTS: readonly string[] = Object.freeze(['doc-q4', 'doc-invoice-batch']);
export const OVERWRITTEN_PHOTOS: readonly string[] = Object.freeze(['pic-0733', 'pic-0784']);
/** The deleted file the player keeps as evidence instead of restoring (personal data the attacker removed). */
export const DELETED_EVIDENCE: readonly string[] = Object.freeze(['del-ssn']);

const planted = new Set(PLANTED);
const keptAsEvidence = new Set(DELETED_EVIDENCE);
const inWindow = (f: EvidenceFile) => f.modified >= STORY.salvageStart && f.modified <= STORY.salvageEnd;

export const REQUIRED: readonly string[] = Object.freeze(
  files.filter((f) => inWindow(f) && !planted.has(f.id) && !keptAsEvidence.has(f.id)).map((f) => f.id),
);

/** The name of an evidence file, for text placeholders. */
export function evidenceName(id: string): string {
  const f = byId.get(id);
  if (!f) throw new Error(`Unknown evidence file ${id}`);
  return f.name;
}

/** `C:/My Documents/x.doc` as the Terminal path `/My Documents/x.doc` (or `/mnt/e/...` for other drives). */
export function posixOfVolume(volumePath: string): string {
  const r = toPosix(volumePath) as { ok: boolean; value: string };
  if (!r.ok) throw new Error(`Bad volume path ${volumePath}`);
  return r.value;
}

/** Where a file lives on the server disk, as a Terminal path. */
export function originalPath(id: string): string {
  const f = byId.get(id);
  if (!f) throw new Error(`Unknown evidence file ${id}`);
  return posixOfVolume(`${f.dir}/${f.name}`);
}

/** Where the export puts a file: `E:\Recovered\<name>` (Terminal path `/mnt/e/Recovered/<name>`). */
export function recoveredPath(id: string, recoveredDir: string): string {
  return `${posixOfVolume(recoveredDir)}/${evidenceName(id)}`;
}
