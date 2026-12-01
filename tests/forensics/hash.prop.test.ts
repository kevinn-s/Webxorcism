import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { md5, sha1 } from '../../apps/forensics/core/hash.js';

const nodeHash = (algo: string, bytes: Uint8Array) => createHash(algo).update(Buffer.from(bytes)).digest('hex');

describe('md5 / sha1', () => {
  it('match the RFC / FIPS test vectors', () => {
    const abc = new TextEncoder().encode('abc');
    expect(md5(new Uint8Array())).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5(abc)).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(sha1(new Uint8Array())).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(sha1(abc)).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
  });

  it('agree with node crypto across lengths that cross block boundaries', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 600 }), bytes => {
        expect(md5(bytes)).toBe(nodeHash('md5', bytes));
        expect(sha1(bytes)).toBe(nodeHash('sha1', bytes));
      })
    );
  });
});
