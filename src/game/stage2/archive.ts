/**
 * The archive format `unzip` reads. A real zip needs a deflate decoder, which the game does not otherwise
 * carry, so backups are stored in a small text container with the same role: a header, then JSON.
 *
 *   PK\u0003\u0004SERAZIP1\n{"files":[{"path":"wp-config.php","content":"..."}]}
 *
 * The header starts like a zip's local file header, so the file looks like an archive in a hex view.
 * Entry paths are relative and must not climb out of the destination (no `..`, no drive, no leading `/`).
 */

export const ARCHIVE_HEADER = 'PK\u0003\u0004SERAZIP1\n';

export interface ArchiveEntry {
  readonly path: string;
  readonly content: string;
}

export type ParsedArchive = { ok: true; entries: ArchiveEntry[] } | { ok: false; reason: string };

export function buildArchive(files: Readonly<Record<string, string>>): string {
  const entries = Object.entries(files).map(([path, content]) => ({ path, content }));
  return ARCHIVE_HEADER + JSON.stringify({ files: entries });
}

/** An entry path that stays inside the destination. Returns the cleaned path or null. */
export function safeEntryPath(raw: string): string | null {
  if (typeof raw !== 'string' || raw === '' || raw.includes('\0')) return null;
  const segments = raw.replaceAll('\\', '/').split('/').filter((s) => s !== '' && s !== '.');
  if (!segments.length || segments.some((s) => s === '..') || /^[A-Za-z]:/.test(segments[0]!)) return null;
  if (raw.startsWith('/') || raw.startsWith('\\')) return null;
  return segments.join('/');
}

export function parseArchive(text: string): ParsedArchive {
  if (!text.startsWith(ARCHIVE_HEADER)) return { ok: false, reason: 'End-of-central-directory signature not found.' };
  let data: unknown;
  try {
    data = JSON.parse(text.slice(ARCHIVE_HEADER.length));
  } catch {
    return { ok: false, reason: 'The archive is damaged.' };
  }
  const files = (data as { files?: unknown } | null)?.files;
  if (!Array.isArray(files)) return { ok: false, reason: 'The archive is damaged.' };
  const entries: ArchiveEntry[] = [];
  for (const f of files) {
    const path = safeEntryPath((f as { path?: unknown })?.path as string);
    const content = (f as { content?: unknown })?.content;
    if (path === null || typeof content !== 'string') return { ok: false, reason: 'The archive holds an entry that cannot be extracted.' };
    entries.push({ path, content });
  }
  return { ok: true, entries };
}
