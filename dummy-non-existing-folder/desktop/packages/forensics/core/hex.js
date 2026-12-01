/**
 * Format bytes as a classic hex dump: an 8-digit offset, 16 hex pairs (split 8 + 8), then the ASCII gutter
 * with non-printable bytes shown as '.'. Pure and string-only so the Hex View can render it with text nodes.
 */

const hex2 = n => n.toString(16).padStart(2, '0').toUpperCase();

/** @param {Uint8Array} bytes @returns {Array<{ offset: string, hex: string, ascii: string }>} */
export function hexRows(bytes, { bytesPerRow = 16 } = {}) {
  const rows = [];
  for (let i = 0; i < bytes.length; i += bytesPerRow) {
    const slice = bytes.subarray(i, i + bytesPerRow);
    const cells = [];
    let ascii = '';
    for (let j = 0; j < bytesPerRow; j++) {
      if (j < slice.length) {
        cells.push(hex2(slice[j]));
        const c = slice[j];
        ascii += c >= 0x20 && c <= 0x7e ? String.fromCharCode(c) : '.';
      } else {
        cells.push('  ');
        ascii += ' ';
      }
    }
    const half = bytesPerRow / 2;
    const hexText = `${cells.slice(0, half).join(' ')}  ${cells.slice(half).join(' ')}`;
    rows.push({ offset: i.toString(16).padStart(8, '0').toUpperCase(), hex: hexText, ascii });
  }
  return rows;
}

/** One multi-line string, for copy or the manifest. */
export function hexDump(bytes, options) {
  return hexRows(bytes, options)
    .map(r => `${r.offset}  ${r.hex}  |${r.ascii}|`)
    .join('\n');
}
