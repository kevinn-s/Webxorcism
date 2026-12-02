import { beforeEach, describe, expect, it } from 'vitest';
import { createShell } from '../../apps/terminal/core/shell.js';
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';
import { tokenize, quote } from '../../apps/terminal/core/tokenize.js';
import { resolveUserPath } from '../../apps/terminal/core/posix-path.js';
import { FakeVolume } from './fake-volume.js';

function freshShell() {
  const fs = createPosixFs(new FakeVolume());
  for (const dir of ['/home', '/home/op', '/data/sub', '/mnt/e']) fs.mkdir(dir, { parents: true });
  fs.writeFile('/home/op/a.txt', 'one\ntwo\nthree\nfour\n');
  fs.writeFile('/data/sub/Hit.LOG', 'x');
  fs.writeFile('/data/b.txt', 'y');
  return { shell: createShell({ fs }), fs };
}

describe('drive paths', () => {
  it('resolveUserPath maps C:\\ and e:/ paths and leaves POSIX paths alone', () => {
    expect(resolveUserPath('/home/op', 'C:\\data\\sub', '/home/op')).toBe('/data/sub');
    expect(resolveUserPath('/home/op', 'e:/x', '/home/op')).toBe('/mnt/e/x');
    expect(resolveUserPath('/home/op', 'a.txt', '/home/op')).toBe('/home/op/a.txt');
  });

  it('an unquoted C:\\ word keeps its backslashes; other words keep bash escaping', () => {
    const t = tokenize('cat C:\\data\\b.txt a\\ b');
    expect(t.ok && t.value.map(x => x.value)).toEqual(['cat', 'C:\\data\\b.txt', 'a b']);
  });

  it('quote() still round-trips a drive path', () => {
    const t = tokenize(quote('C:\\data\\b.txt'));
    expect(t.ok && t.value.map(x => x.value)).toEqual(['C:\\data\\b.txt']);
  });

  it('commands and redirects accept drive paths', async () => {
    const { shell } = freshShell();
    expect((await shell.run('cat C:\\data\\b.txt')).stdout).toBe('y\n');
    await shell.run('echo hi > C:\\data\\new.txt');
    expect((await shell.run('cat /data/new.txt')).stdout).toBe('hi\n');
  });
});

describe('cp, tail, wc, find', () => {
  let shell: ReturnType<typeof createShell>;
  beforeEach(() => {
    shell = freshShell().shell;
  });

  it('cp copies a file, into a directory too, and keeps the source', async () => {
    expect((await shell.run('cp a.txt b.txt')).exitCode).toBe(0);
    expect((await shell.run('cat b.txt')).stdout).toBe('one\ntwo\nthree\nfour\n');
    await shell.run('cp a.txt /data');
    expect((await shell.run('cat /data/a.txt')).stdout).toContain('three');
    expect((await shell.run('cat a.txt')).exitCode).toBe(0);
    expect((await shell.run('cp nope.txt x')).exitCode).toBe(1);
    expect((await shell.run('cp /data x')).stderr).toContain('omitting directory');
  });

  it('tail prints the last lines, from a file and from a pipe', async () => {
    expect((await shell.run('tail -n 2 a.txt')).stdout).toBe('three\nfour\n');
    expect((await shell.run('cat a.txt | tail -n1')).stdout).toBe('four\n');
    expect((await shell.run('tail -n x a.txt')).exitCode).toBe(2);
  });

  it('wc counts lines, words and bytes', async () => {
    expect((await shell.run('wc a.txt')).stdout).toBe('4 4 19 a.txt\n');
    expect((await shell.run('wc -l a.txt')).stdout).toBe('4 a.txt\n');
    expect((await shell.run('cat a.txt | wc -l')).stdout).toBe('4\n');
  });

  it('find filters by name, case-insensitive name and type', async () => {
    expect((await shell.run('find /data -name "*.txt"')).stdout).toBe('/data/b.txt\n');
    expect((await shell.run('find /data -iname "hit.log"')).stdout).toBe('/data/sub/Hit.LOG\n');
    expect((await shell.run('find /data -type d')).stdout).toBe('/data\n/data/sub\n');
    expect((await shell.run('find /data -type f')).stdout.split('\n').filter(Boolean)).toHaveLength(2);
    expect((await shell.run('find /nope')).exitCode).toBe(1);
    expect((await shell.run('find /data -delete')).exitCode).toBe(1);
  });
});
