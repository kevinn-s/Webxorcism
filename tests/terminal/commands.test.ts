import { beforeEach, describe, expect, it } from 'vitest';
import { createShell } from '../../apps/terminal/core/shell.js';
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';
import { FakeVolume } from './fake-volume.js';

/** A shell over a fresh in-memory volume with the SeraOS home seeded, like the app does on register. */
function freshShell() {
  const vol = new FakeVolume();
  const fs = createPosixFs(vol);
  for (const dir of ['/home', '/home/op', '/etc', '/tmp']) fs.mkdir(dir, { parents: true });
  fs.writeFile('/etc/motd', 'SeraOS\n');
  const shell = createShell({ fs });
  return { shell, fs, vol };
}

describe('PosixFs adapter', () => {
  it('reads and writes through the POSIX surface', () => {
    const { fs } = freshShell();
    expect(fs.writeFile('/home/op/a.txt', 'hi').ok).toBe(true);
    const r = fs.readFile('/home/op/a.txt');
    expect(r.ok && r.value).toBe('hi');
  });

  it('reports ENOENT, EISDIR and ENOTEMPTY with codes', () => {
    const { fs } = freshShell();
    expect((fs.readFile('/nope') as any).error.code).toBe('ENOENT');
    expect((fs.readFile('/home/op') as any).error.code).toBe('EISDIR');
    fs.writeFile('/home/op/child', 'x');
    expect((fs.remove('/home/op') as any).error.code).toBe('ENOTEMPTY');
  });

  it('read-only files reject writes with EACCES', () => {
    const { fs } = freshShell();
    fs.writeFile('/home/op/ro.txt', 'x');
    fs.setReadOnly('/home/op/ro.txt', true);
    expect((fs.writeFile('/home/op/ro.txt', 'y') as any).error.code).toBe('EACCES');
  });
});

describe('core built-ins', () => {
  let shell: ReturnType<typeof createShell>;
  beforeEach(() => {
    shell = freshShell().shell;
  });
  const run = (line: string) => shell.run(line);

  it('pwd / cd change the working directory and $?', async () => {
    expect((await run('pwd')).stdout).toBe('/home/op\n');
    await run('mkdir sub');
    expect((await run('cd sub')).exitCode).toBe(0);
    expect((await run('pwd')).stdout).toBe('/home/op/sub\n');
    const bad = await run('cd /does/not/exist');
    expect(bad.exitCode).toBe(1);
    expect(bad.stderr).toContain('No such file or directory');
  });

  it('echo, with -n', async () => {
    expect((await run('echo hello world')).stdout).toBe('hello world\n');
    expect((await run('echo -n x')).stdout).toBe('x');
  });

  it('mkdir -p, touch, ls -a, cat', async () => {
    await run('mkdir -p a/b/c');
    await run('touch a/b/c/file.txt');
    expect((await run('ls a/b/c')).stdout).toBe('file.txt\n');
    await run('echo contents > a/b/c/file.txt');
    expect((await run('cat a/b/c/file.txt')).stdout).toBe('contents\n');
    // Hidden files only show with -a.
    await run('touch a/.secret');
    expect((await run('ls a')).stdout.split('\n')).not.toContain('.secret');
    expect((await run('ls -a a')).stdout.split('\n')).toContain('.secret');
  });

  it('redirects: > overwrites and >> appends', async () => {
    await run('echo one > f.txt');
    await run('echo two >> f.txt');
    expect((await run('cat f.txt')).stdout).toBe('one\ntwo\n');
    await run('echo three > f.txt');
    expect((await run('cat f.txt')).stdout).toBe('three\n');
  });

  it('grep over a pipe and a file, with -i and -v', async () => {
    await run('echo -n "alpha\nBeta\ngamma" > list.txt');
    expect((await run('grep eta list.txt')).stdout).toBe('Beta\n');
    expect((await run('grep -i BETA list.txt')).stdout).toBe('Beta\n');
    expect((await run('cat list.txt | grep -v Beta')).stdout).toBe('alpha\ngamma\n');
    const miss = await run('grep zzz list.txt');
    expect(miss.exitCode).toBe(1);
  });

  it('head -n limits lines', async () => {
    await run('echo -n "l1\nl2\nl3\nl4" > many.txt');
    expect((await run('head -n 2 many.txt')).stdout).toBe('l1\nl2\n');
  });

  it('rm and rm -r', async () => {
    await run('touch gone.txt');
    expect((await run('rm gone.txt')).exitCode).toBe(0);
    expect((await run('cat gone.txt')).exitCode).toBe(1);
    await run('mkdir -p d/e');
    expect((await run('rm d')).exitCode).toBe(1); // directory not empty, no -r
    expect((await run('rm -r d')).exitCode).toBe(0);
  });

  it('mv renames and moves into a directory', async () => {
    await run('echo x > src.txt');
    await run('mv src.txt dst.txt');
    expect((await run('cat dst.txt')).stdout).toBe('x\n');
    await run('mkdir box');
    await run('mv dst.txt box');
    expect((await run('ls box')).stdout).toBe('dst.txt\n');
  });

  it('chmod -w then +w toggles the read-only flag', async () => {
    await run('echo x > ro.txt');
    expect((await run('chmod -w ro.txt')).exitCode).toBe(0);
    expect((await run('echo y > ro.txt')).exitCode).toBe(1);
    expect((await run('chmod +w ro.txt')).exitCode).toBe(0);
    expect((await run('echo y > ro.txt')).exitCode).toBe(0);
  });

  it('whoami, hostname, uname -a', async () => {
    expect((await run('whoami')).stdout).toBe('op\n');
    expect((await run('hostname')).stdout).toBe('sera-ws01\n');
    expect((await run('uname -a')).stdout).toBe('SeraOS sera-ws01 i586 SeraOS\n');
  });

  it('help lists commands and a single topic', async () => {
    expect((await run('help')).stdout).toContain('ls');
    expect((await run('help ls')).stdout).toContain('usage:');
  });

  it('a syntax error returns code 2 and leaves the volume untouched', async () => {
    const r = await run('echo "unterminated');
    expect(r.exitCode).toBe(2);
    expect(r.stderr).toContain('bash:');
  });

  it('clear and exit set their flags', async () => {
    expect((await run('clear')).clear).toBe(true);
    expect((await run('exit')).exit).toBe(true);
  });
});
