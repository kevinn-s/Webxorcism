import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  resolvePath,
  toVolume,
  toPosix,
  samePath,
  isValidSegment,
  dirname,
  basename,
} from '../../apps/terminal/core/posix-path.js';

/** An arbitrary canonical AbsPath built from valid segments (no reserved `mnt` top-level under C:). */
const segment = fc
  .string({ minLength: 1, maxLength: 8 })
  .filter(s => isValidSegment(s) && !/[\s]/.test(s) && s.toLowerCase() !== 'mnt');
const absPath = fc.array(segment, { maxLength: 6 }).map(segs => '/' + segs.join('/'));

describe('resolvePath (Properties 1-4)', () => {
  it('Property 1: output is canonical (no empty, . or .. segments)', () => {
    fc.assert(
      fc.property(absPath, fc.string(), (cwd, input) => {
        const out = resolvePath(cwd, input, '/home/op');
        expect(out.startsWith('/')).toBe(true);
        for (const seg of out.slice(1).split('/')) {
          if (seg === '') continue; // only the root case
          expect(seg === '.' || seg === '..').toBe(false);
        }
      }),
    );
  });

  it('Property 2: idempotence', () => {
    fc.assert(
      fc.property(absPath, fc.string(), (cwd, input) => {
        const once = resolvePath(cwd, input, '/home/op');
        expect(resolvePath(cwd, once, '/home/op')).toBe(once);
      }),
    );
  });

  it('Property 3: absolute input is independent of cwd', () => {
    fc.assert(
      fc.property(absPath, absPath, absPath, (cwdA, cwdB, p) => {
        expect(resolvePath(cwdA, p, '/home/op')).toBe(resolvePath(cwdB, p, '/home/op'));
      }),
    );
  });

  it('resolves ~ and ~/ against home', () => {
    expect(resolvePath('/', '~', '/home/op')).toBe('/home/op');
    expect(resolvePath('/', '~/notes', '/home/op')).toBe('/home/op/notes');
  });

  it('.. at root stays at root', () => {
    expect(resolvePath('/', '../../..', '/home/op')).toBe('/');
  });
});

describe('toVolume / toPosix round trips (Properties 5-7)', () => {
  it('Property 5: POSIX -> volume -> POSIX round trip for C: paths', () => {
    fc.assert(
      fc.property(absPath, p => {
        const v = toVolume(p);
        expect(v.ok).toBe(true);
        if (v.ok) {
          const back = toPosix(v.value);
          expect(back.ok).toBe(true);
          if (back.ok) expect(back.value).toBe(p);
        }
      }),
    );
  });

  it('maps / to C:/ and C:/ back to /', () => {
    expect(toVolume('/')).toEqual({ ok: true, value: 'C:/' });
    expect(toPosix('C:/')).toEqual({ ok: true, value: '/' });
  });

  it('maps other drives under /mnt/<letter>', () => {
    expect(toPosix('A:/x')).toEqual({ ok: true, value: '/mnt/a/x' });
    expect(toVolume('/mnt/a/x')).toEqual({ ok: true, value: 'A:/x' });
  });

  it('rejects reserved /mnt/c and a bare /mnt', () => {
    expect(toVolume('/mnt/c/x').ok).toBe(false);
    expect(toVolume('/mnt').ok).toBe(false);
  });

  it('toPosix accepts backslashes and any drive-letter case', () => {
    expect(toPosix('c:\\a\\b')).toEqual({ ok: true, value: '/a/b' });
  });

  it('rejects a path with no drive', () => {
    expect(toPosix('no-drive').ok).toBe(false);
  });
});

describe('samePath (Property 8)', () => {
  it('is reflexive and case-insensitive', () => {
    fc.assert(
      fc.property(absPath, p => {
        expect(samePath(p, p)).toBe(true);
        expect(samePath(p, p.toUpperCase())).toBe(true);
      }),
    );
  });
});

describe('dirname / basename', () => {
  it('splits paths and handles root', () => {
    expect(dirname('/a/b/c')).toBe('/a/b');
    expect(basename('/a/b/c')).toBe('c');
    expect(dirname('/a')).toBe('/');
    expect(dirname('/')).toBe('/');
    expect(basename('/')).toBe('');
  });
});
