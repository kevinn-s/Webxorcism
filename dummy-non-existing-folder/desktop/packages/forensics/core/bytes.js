/**
 * Synthesises the leading bytes of an evidence file for the Hex View and the signature check. The evidence
 * image stores each file's declared magic (what its real content is) and its extension (what it claims to be);
 * a mismatch is how the player catches a disguised executable (`4D 5A` `MZ` inside a `.png`).
 */

const te = new TextEncoder();

/** Canonical leading bytes for each file signature we model. */
const SIGNATURES = {
  MZ: [0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00],
  PE: [0x4d, 0x5a, 0x90, 0x00], // alias, same as MZ
  PNG: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  JPEG: [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01],
  GIF: [...te.encode('GIF89a')],
  PDF: [...te.encode('%PDF-1.4\n')],
  WAV: [...te.encode('RIFF'), 0x24, 0x00, 0x00, 0x00, ...te.encode('WAVEfmt ')],
  OLE: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], // legacy .doc/.xls compound file
  ZIP: [0x50, 0x4b, 0x03, 0x04], // .docx/.xlsx are zip containers
  TEXT: []
};

/** The signature an honest file of this extension would have. The last extension is the one that counts. */
export function expectedSignature(name) {
  const ext = name.split('.').pop().toLowerCase();
  const map = {
    exe: 'MZ', dll: 'MZ', scr: 'MZ',
    png: 'PNG',
    jpg: 'JPEG', jpeg: 'JPEG',
    gif: 'GIF',
    pdf: 'PDF',
    wav: 'WAV',
    doc: 'OLE', xls: 'OLE',
    docx: 'ZIP', xlsx: 'ZIP', pptx: 'ZIP',
    txt: 'TEXT', csv: 'TEXT', log: 'TEXT', php: 'TEXT', ini: 'TEXT', bat: 'TEXT', htm: 'TEXT', html: 'TEXT'
  };
  return map[ext] ?? null;
}

/** mulberry32 for deterministic filler bytes, so a file's hex dump is the same on every open. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function seedFromString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The first `length` bytes of a file: its real signature, then either its text content (for text-like files)
 * or deterministic filler. Used by the Hex View and by the signature check.
 * @param {{ name: string, magic?: string, text?: string }} file
 */
export function headBytes(file, length = 256) {
  const out = new Uint8Array(length);
  const sig = SIGNATURES[file.magic ?? 'TEXT'] ?? [];
  out.set(sig.slice(0, length), 0);
  let offset = sig.length;
  if (file.magic === 'TEXT' || file.magic === undefined) {
    const body = te.encode(file.text ?? '');
    const copy = body.slice(0, length - offset);
    out.set(copy, offset);
    offset += copy.length;
    return out.slice(0, Math.max(offset, Math.min(length, (file.text ? body.length : 0) + sig.length)));
  }
  // Binary: a little readable content after the signature, then deterministic filler to `length`.
  if (file.text) {
    const body = te.encode(file.text).slice(0, Math.max(0, length - offset - 16));
    out.set(body, offset);
    offset += body.length;
  }
  const rand = seeded(seedFromString(file.name + (file.magic ?? '')));
  for (let i = offset; i < length; i++) out[i] = rand() & 0xff;
  return out;
}

/** The actual signature group of the first bytes (what the content really is). */
export function detectSignature(bytes) {
  const starts = (sig, name) => (sig.every((b, i) => bytes[i] === b) ? name : null);
  return (
    starts(SIGNATURES.MZ.slice(0, 2), 'MZ') ||
    starts(SIGNATURES.PNG, 'PNG') ||
    starts(SIGNATURES.JPEG.slice(0, 3), 'JPEG') ||
    starts(SIGNATURES.GIF, 'GIF') ||
    starts(SIGNATURES.PDF.slice(0, 5), 'PDF') ||
    starts(SIGNATURES.WAV.slice(0, 4), 'WAV') ||
    starts(SIGNATURES.OLE, 'OLE') ||
    starts(SIGNATURES.ZIP, 'ZIP') ||
    'TEXT'
  );
}

/** MIME type implied by a content signature (what the bytes really are). */
export const SIGNATURE_MIME = {
  MZ: 'application/x-dosexec',
  PNG: 'image/png',
  JPEG: 'image/jpeg',
  GIF: 'image/gif',
  PDF: 'application/pdf',
  WAV: 'audio/x-wav',
  OLE: 'application/x-ole-storage',
  ZIP: 'application/zip',
  TEXT: 'text/plain'
};

const EXTENSION_MIME = {
  exe: 'application/x-dosexec', dll: 'application/x-dosexec', scr: 'application/x-dosexec',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp',
  pdf: 'application/pdf',
  wav: 'audio/x-wav', mp3: 'audio/mpeg',
  doc: 'application/msword', xls: 'application/vnd.ms-excel', mdb: 'application/x-msaccess',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain', csv: 'text/csv', log: 'text/plain', ini: 'text/plain', bat: 'text/x-msdos-batch',
  php: 'text/x-php', js: 'text/javascript', htm: 'text/html', html: 'text/html'
};

/** The last extension of a name, lowercase, without the dot ('' when there is none). */
export function extensionOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
}

/** MIME type a file claims by its (last) extension, or null when unknown. */
export function mimeByExtension(name) {
  return EXTENSION_MIME[extensionOf(name)] ?? null;
}

export const SIGNATURE_LABEL = {
  MZ: 'DOS/Windows executable (MZ)',
  PNG: 'PNG image',
  JPEG: 'JPEG image',
  GIF: 'GIF image',
  PDF: 'PDF document',
  WAV: 'WAV audio',
  OLE: 'Legacy Office document',
  ZIP: 'ZIP / Office Open XML',
  TEXT: 'Plain text / script'
};
