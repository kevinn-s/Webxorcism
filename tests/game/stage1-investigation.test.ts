import { describe, expect, it } from 'vitest';
import { startSiteRenderer } from '../../src/bridge/site-renderer';
import { resolveCheckpoint } from '../../src/core/checkpoint';
import { CHECKPOINTS } from '../../src/game/checkpoints';
import { STORY_START, storyNow } from '../../src/game/stage1/clock';
import { GALLERY_ERROR, MISSING_PAGES, PAGE_PATHS, renderSite, siteStatus } from '../../src/game/stage1/site-render';
import { BACKDOOR, GALLERY_TEMPLATE, GALLERY_TEMPLATE_BODY, PLUGIN_DIR, STOMP_FROM, WEBSHELL_RECENT, WEBSHELL_STOMPED, WEB_ROOT, webrootFixture } from '../../src/game/stage1/webroot';
import { createPosixFs } from '../../apps/terminal/core/volume-fs.js';
import { FakeVolume } from '../terminal/fake-volume.js';
import { makeHarness } from '../support/command-harness';

const fixture = webrootFixture();

/** A harness whose volume holds the Stage 1 web root, dated, with the story clock. */
function webHarness() {
  const h = makeHarness({ stage1: true });
  for (const [path, content] of Object.entries(fixture.files)) {
    h.fs.mkdir(path.replace(/\/[^/]+$/, ''), { parents: true });
    h.fs.writeFile(path, content);
  }
  for (const [path, time] of Object.entries(fixture.times)) h.fs.setTimes(path, time);
  return h;
}

describe('the web root fixture', () => {
  it('dates the core files 2021, the config 2003, and the first webshell inside the attack window', () => {
    expect(new Date(fixture.times[STOMP_FROM]!).getUTCFullYear()).toBe(2021);
    expect(new Date(fixture.times[`${WEB_ROOT}/wp-config.php`]!).getUTCFullYear()).toBe(2003);
    const t = fixture.times[WEBSHELL_RECENT]!;
    expect(t).toBeGreaterThanOrEqual(Date.UTC(2003, 10, 20, 19, 10)); // 02:10 +0700 on 21 Nov
    expect(t).toBeLessThanOrEqual(Date.UTC(2003, 10, 20, 20, 10));
  });

  it('the backdoor and the second webshell copy a core file\'s exact time (timestomping)', () => {
    expect(fixture.times[BACKDOOR]).toBe(fixture.times[STOMP_FROM]);
    expect(fixture.times[WEBSHELL_STOMPED]).toBe(fixture.times[`${WEB_ROOT}/wp-load.php`]);
  });

  it('every dated path is also a file, and every file has a date', () => {
    expect(Object.keys(fixture.times).sort()).toEqual(Object.keys(fixture.files).sort());
  });

  it('the vulnerable plugin passes user input straight to file_get_contents (step 9)', () => {
    const src = fixture.files[`${PLUGIN_DIR}/jsmol.php`]!;
    expect(src).toContain("$query = $_GET['query']");
    expect(src).toContain('file_get_contents( $query )');
  });

  it('the backdoor is oversized next to its siblings and hides a base64 blob it evaluates (step 11)', () => {
    const hello = fixture.files[BACKDOOR]!;
    const siblings = Object.entries(fixture.files).filter(([p]) => /\/wp-content\/plugins\/[^/]+\.php$/.test(p) && p !== BACKDOOR);
    expect(siblings.length).toBeGreaterThan(0);
    for (const [, body] of siblings) expect(hello.length).toBeGreaterThan(body.length * 3);
    const blob = /base64_decode\( '([A-Za-z0-9+/=]+)' \)/.exec(hello)![1]!;
    expect(atob(blob)).toContain("$_REQUEST['cmd']");
  });

  it('the checkpoint s1-freeze writes the fixture with its dates, and s2-isolate takes it away again', () => {
    const s1 = resolveCheckpoint(CHECKPOINTS, 's1-freeze');
    expect(s1.ok && s1.value.times[BACKDOOR]).toBe(fixture.times[BACKDOOR]);
    expect(s1.ok && s1.value.files[BACKDOOR]).toBe(fixture.files[BACKDOOR]);
    const s2 = resolveCheckpoint(CHECKPOINTS, 's2-isolate');
    expect(s2.ok && Object.keys(s2.value.files).filter((p) => p.startsWith(WEB_ROOT))).toEqual([]);
    expect(s2.ok && Object.keys(s2.value.times).filter((p) => p.startsWith(WEB_ROOT))).toEqual([]);
  });
});

describe('the investigation, as the plot plays it', () => {
  it('step 11: ls -la shows hello.php with a 2021 date like its neighbours, and cat shows the blob', async () => {
    const h = webHarness();
    const ls = (await h.run(`ls -la ${WEB_ROOT}/wp-content/plugins`)).stdout;
    const line = ls.split('\n').find((l: string) => l.endsWith('hello.php'))!;
    expect(line).toMatch(/2021-03-18 09:12/); // the story's +0700 wall clock
    expect(await h.run(`cat ${BACKDOOR}`).then((r) => r.stdout)).toContain('eval( base64_decode(');
    // the size gives it away: it is the biggest PHP file in its folder
    const sizes = ls.split('\n').filter((l: string) => l.endsWith('.php')).map((l: string) => ({ name: l.split(' ').pop()!, size: Number(l.split(/\s+/)[4]) }));
    expect(sizes.sort((a: { size: number }, b: { size: number }) => b.size - a.size)[0]!.name).toBe('hello.php');
  });

  it('touch -r copies a reference time exactly, and touch -d sets a wall-clock time in +0700', async () => {
    const h = webHarness();
    h.fs.mkdir('/tmp', { parents: true });
    h.fs.writeFile('/tmp/x.txt', 'x');
    h.fs.writeFile('/tmp/y.txt', 'y');
    expect((await h.run(`touch -r ${STOMP_FROM} /tmp/x.txt`)).exitCode).toBe(0);
    expect(h.fs.stat('/tmp/x.txt')).toMatchObject({ value: { mtime: fixture.times[STOMP_FROM] } });
    expect(h.fs.readFile('/tmp/x.txt')).toMatchObject({ value: 'x' }); // content kept
    await h.run('touch -d "2003-11-21 02:31" /tmp/y.txt');
    expect((h.fs.stat('/tmp/y.txt') as any).value.mtime).toBe(Date.UTC(2003, 10, 20, 19, 31));
    expect((await h.run('touch -r /nope /tmp/x.txt')).exitCode).toBe(1);
    expect((await h.run('touch -d tomorrow /tmp/x.txt')).stderr).toContain('invalid date format');
    expect((await h.run('touch -z /tmp/x.txt')).exitCode).toBe(2);
  });

  it('touch creates a missing file empty and keeps an existing file\'s content', async () => {
    const h = webHarness();
    h.fs.mkdir('/tmp', { parents: true });
    await h.run('touch /tmp/new.txt');
    expect(h.fs.readFile('/tmp/new.txt')).toMatchObject({ value: '' });
    h.fs.writeFile('/tmp/old.txt', 'keep');
    await h.run('touch /tmp/old.txt');
    expect(h.fs.readFile('/tmp/old.txt')).toMatchObject({ value: 'keep' });
  });

  it('step 17: with the story clock, find -mtime -1 lists tmp_up.php and not avatar.jpg.php', async () => {
    const h = webHarness();
    const out = await h.runAt(storyNow(STORY_START, 0), `find ${WEB_ROOT} -name "*.php" -mtime -1`);
    expect(out.stdout.trim().split('\n')).toEqual([WEBSHELL_RECENT]);
    const all = await h.runAt(storyNow(STORY_START, 0), `find ${WEB_ROOT}/wp-content/uploads -name "*.php"`);
    expect(all.stdout.trim().split('\n').sort()).toEqual([WEBSHELL_RECENT, WEBSHELL_STOMPED].sort()); // the date filter alone misses one
    // a 2021 date on a 2003 machine is after the clock: it matches no -mtime test, so the stomped shell hides from both
    const old = await h.runAt(storyNow(STORY_START, 0), `find ${WEB_ROOT}/wp-content/uploads -name "*.php" -mtime +100`);
    expect(old.stdout).toBe('');
  });

  it('step 17: grep -rnE finds the real shells, the backdoor and the honest noise, with file and line', async () => {
    const h = webHarness();
    const out = (await h.run(`grep -rnE "eval\\(|base64_decode\\(|system\\(|passthru\\(" ${WEB_ROOT}`)).stdout.split('\n').filter(Boolean);
    const files = new Set(out.map((l: string) => l.split(':')[0]));
    for (const f of [BACKDOOR, WEBSHELL_RECENT, WEBSHELL_STOMPED]) expect(files.has(f), f).toBe(true);
    // honest hits: a library that decodes base64 and a comment that mentions system()
    expect(files.has(`${WEB_ROOT}/wp-includes/ID3/getid3.lib.php`)).toBe(true);
    expect(files.has(`${WEB_ROOT}/wp-content/themes/twentytwenty/inc/template-tags.php`)).toBe(true);
    expect(files.has(`${WEB_ROOT}/wp-config.php`)).toBe(false);
    expect(out.every((l: string) => /^\/var\/www\/html\/.+:\d+:/.test(l))).toBe(true);
  });

  it('grep flags: -l lists files once, -c counts, -i ignores case, -r needs a folder, a bad pattern is reported', async () => {
    const h = webHarness();
    expect((await h.run(`grep -rl base64_decode ${WEB_ROOT}`)).stdout.trim().split('\n').sort()).toEqual([BACKDOOR, `${WEB_ROOT}/wp-includes/ID3/getid3.lib.php`, WEBSHELL_STOMPED].sort());
    expect((await h.run(`grep -c "DB_" ${WEB_ROOT}/wp-config.php`)).stdout.trim()).toBe('4');
    expect((await h.run(`grep -i HELLO ${BACKDOOR}`)).exitCode).toBe(0);
    expect((await h.run(`grep x ${WEB_ROOT}`)).stderr).toContain('Is a directory');
    expect((await h.run('grep -E "(" /etc/motd')).exitCode).toBe(2);
    expect((await h.run('grep -rn zzzznomatch /var/www')).exitCode).toBe(1);
  });

  it('steps 10, 12 and 18: the plugin, the backdoor and the webshells can be removed; the folder itself stays held', async () => {
    const h = webHarness();
    expect((await h.run(`rm -r ${PLUGIN_DIR}`)).exitCode).toBe(0);
    expect((await h.run(`rm ${BACKDOOR}`)).exitCode).toBe(0);
    expect((await h.run(`rm ${WEBSHELL_RECENT} ${WEBSHELL_STOMPED}`)).exitCode).toBe(0);
    for (const gone of [PLUGIN_DIR, BACKDOOR, WEBSHELL_RECENT, WEBSHELL_STOMPED]) expect(h.fs.exists(gone), gone).toBe(false);
    expect((await h.run(`rm -rf ${WEB_ROOT}`)).exitCode).toBe(1);
    // nothing else was touched
    expect(h.fs.exists(`${WEB_ROOT}/wp-config.php`)).toBe(true);
    const left = (await h.run(`grep -rnE "eval\\(|passthru\\(" ${WEB_ROOT}`)).stdout;
    expect(left).toBe('');
  });

  it('the mv form of step 10 works too', async () => {
    const h = webHarness();
    h.fs.mkdir('/tmp/quarantine', { parents: true });
    expect((await h.run(`mv ${PLUGIN_DIR} /tmp/quarantine/jsmol2wp`)).exitCode).toBe(0);
    expect(h.fs.exists(PLUGIN_DIR)).toBe(false);
    expect(h.fs.exists('/tmp/quarantine/jsmol2wp/jsmol.php')).toBe(true);
  });
});

describe('the story clock', () => {
  it('starts at 14:00 on 21 Nov 2003 (+0700) and only moves forward', () => {
    expect(new Date(STORY_START).toISOString()).toBe('2003-11-21T07:00:00.000Z');
    expect(storyNow(STORY_START, 5000)).toBe(STORY_START + 5000);
    expect(storyNow(STORY_START, -5)).toBe(STORY_START);
    expect(storyNow(STORY_START, NaN)).toBe(STORY_START);
  });

  it('date prints the story time', async () => {
    const h = makeHarness({ stage1: true });
    expect((await h.runAt(STORY_START, 'date')).stdout).toBe('2003-11-21 14:00 +0700\n');
  });
});

describe('the placeholder site (steps 2 and 13)', () => {
  const input = (files: Record<string, string>, dirs: string[] = []) => ({
    exists: (p: string) => p in files || dirs.includes(p),
    read: (p: string) => files[p] ?? null,
  });
  const base = { ...fixture.files };
  const dirs = [PLUGIN_DIR];

  it('while the plugin is installed the gallery works; nothing is broken or disabled yet', () => {
    const s = siteStatus(input(base, dirs));
    expect(s).toEqual({ pluginInstalled: true, templateCallsPlugin: true, featuresBroken: false, featuresDisabled: false });
    expect(renderSite(input(base, dirs))[PAGE_PATHS.gallery]).not.toContain(GALLERY_ERROR);
  });

  it('plugin removed, template unchanged: the gallery throws the PHP error (step 13 is still to do)', () => {
    const s = siteStatus(input(base, []));
    expect(s).toMatchObject({ featuresBroken: true, featuresDisabled: false });
    expect(renderSite(input(base, []))[PAGE_PATHS.gallery]).toContain(GALLERY_ERROR);
  });

  it('plugin removed and the call taken out of the template: clean, and step 13 is done', () => {
    const fixed = { ...base, [GALLERY_TEMPLATE]: GALLERY_TEMPLATE_BODY.replace(/<\?php echo do_shortcode[^\n]*\n/, '') };
    const s = siteStatus(input(fixed, []));
    expect(s).toMatchObject({ featuresBroken: false, featuresDisabled: true });
    const html = renderSite(input(fixed, []))[PAGE_PATHS.gallery]!;
    expect(html).not.toContain('Fatal error');
    expect(html).not.toContain('jsmol');
  });

  it('removing only the template call while the plugin stays is not "disabled"', () => {
    const edited = { ...base, [GALLERY_TEMPLATE]: GALLERY_TEMPLATE_BODY.replace(/<\?php echo do_shortcode[^\n]*\n/, '') };
    expect(siteStatus(input(edited, dirs)).featuresDisabled).toBe(false);
  });

  it('the cursed pages carry the injected text and a CSS jump scare; contact and shop are missing', () => {
    const pages = renderSite(input(base, dirs));
    for (const p of [PAGE_PATHS.index, PAGE_PATHS.about, PAGE_PATHS.news]) {
      expect(pages[p], p).toContain('class="scare"');
      expect(pages[p], p).not.toMatch(/<script/i); // the Browser would not run it, and none is needed
    }
    expect(pages[PAGE_PATHS.gallery]).not.toContain('class="scare"');
    for (const missing of MISSING_PAGES) expect(pages[missing]).toBeUndefined();
  });

  it('the renderer writes the pages, only when they differ, and reports status changes once', () => {
    const vol = new FakeVolume();
    const fs = createPosixFs(vol);
    for (const [path, content] of Object.entries(fixture.files)) {
      fs.mkdir(path.replace(/\/[^/]+$/, ''), { parents: true });
      fs.writeFile(path, content);
    }
    const events = new EventTarget();
    let writes = 0;
    const vfs = Object.assign(events, {
      exists: (p: string) => vol.exists(p),
      read: (p: string) => vol.read(p),
      write: (p: string, c: string) => {
        writes += 1;
        const r = vol.write(p, c);
        events.dispatchEvent(new Event('change'));
        return r;
      },
    });
    const seen: boolean[] = [];
    const r = startSiteRenderer({ vfs: vfs as never, onStatus: (s) => seen.push(s.featuresDisabled) });
    expect(writes).toBe(4); // index, about, news, gallery
    expect(vol.read('C:/var/www/html/index.html')).toContain('I SEE YOU');
    r.refresh();
    expect(writes).toBe(4); // nothing changed: nothing written
    expect(seen).toEqual([false]);

    // the player removes the plugin: the gallery page now shows the error, through the renderer's own listener
    vol.delete('C:' + PLUGIN_DIR);
    events.dispatchEvent(new Event('change'));
    expect(vol.read('C:/var/www/html/gallery.html')).toContain('Fatal error');
    // then takes the call out of the template
    vol.write('C:' + GALLERY_TEMPLATE, '<?php /* Template Name: Gallery */ ?><h1>Gallery</h1>');
    events.dispatchEvent(new Event('change'));
    expect(vol.read('C:/var/www/html/gallery.html')).not.toContain('Fatal error');
    expect(seen).toEqual([false, false, true]); // installed, then removed (broken), then the call taken out
    r.dispose();
    vol.write('C:' + GALLERY_TEMPLATE, GALLERY_TEMPLATE_BODY);
    events.dispatchEvent(new Event('change'));
    expect(vol.read('C:/var/www/html/gallery.html')).not.toContain('Fatal error'); // disposed: no longer follows
  });

  it('no web folder, no pages', () => {
    const vol = new FakeVolume();
    const events = new EventTarget();
    const vfs = Object.assign(events, { exists: (p: string) => vol.exists(p), read: (p: string) => vol.read(p), write: (p: string, c: string) => vol.write(p, c) });
    startSiteRenderer({ vfs: vfs as never });
    expect(vol.exists('C:/var/www/html/index.html')).toBe(false);
  });
});

describe('localPageExists', () => {
  it('maps the Browser address forms to the disk, and counts non-local addresses as present', async () => {
    const { localPageExists } = await import('../../src/bridge/site-renderer');
    const seen: string[] = [];
    const vfs = { exists: (p: string) => (seen.push(p), p === 'C:/var/www/html/index.html') };
    expect(localPageExists(vfs, 'C:/var/www/html/index.html')).toBe(true);
    expect(localPageExists(vfs, 'c:\\var\\www\\html\\index.html')).toBe(false); // the disk is case-insensitive; this fake is not
    expect(localPageExists(vfs, 'file:///C:/var/www/html/index.html')).toBe(true);
    expect(localPageExists(vfs, 'C:/var/www/html/contact.html')).toBe(false);
    expect(localPageExists(vfs, 'http://sera-ws01/')).toBe(true);
    expect(seen).toContain('c:/var/www/html/index.html'); // backslashes became slashes
  });
});
