import { describe, expect, it } from 'vitest';
import { detectSignature, extensionOf, headBytes, mimeByExtension } from '../../apps/forensics/core/bytes.js';
import { CATEGORIES, anomalies, buildCustodyReport, buildManifest, compareDocument, custodyRecord, fileCategory, filterFiles, hasDoubleExtension, signatureMismatch, tagCounts } from '../../apps/forensics/core/evidence-model.js';
import { at } from '../../apps/forensics/core/time.js';
import { EVIDENCE, NODES, SHADOW_COPIES, STORY } from '../../apps/forensics/data/evidence.js';

/**
 * These assert the evidence image directly supports each beat of Stage 2 Phase 2.4 / Phase 3
 * (docs/game-plot.md). If the fixture is regenerated, these are the beats it must keep.
 */
describe('evidence image: Stage 2 salvage beats', () => {
  const files: any[] = EVIDENCE;
  const cutoff = STORY.cutoff;

  it('the breach cutoff is 21 Nov 2003 02:10 (+0700)', () => {
    expect(cutoff).toBe(at('2003-11-21 02:10:00'));
  });

  it('the salvage date preset excludes files modified before 13 Nov', () => {
    const inWindow = filterFiles(files, { node: 'all', from: STORY.salvageStart, to: STORY.salvageEnd });
    expect(inWindow.some((f: any) => f.name === 'archive_2002_summary.txt')).toBe(false);
    expect(inWindow.some((f: any) => f.name === 'Meeting_Notes_Nov.txt')).toBe(true);
  });

  it('Deleted Files node collects exactly the attacker-deleted files', () => {
    const deleted = filterFiles(files, { node: 'deleted' });
    expect(deleted.map((f: any) => f.name).sort()).toEqual([
      'Client_Database_Backup.mdb',
      'IMG_0769.JPG',
      'IMG_0786.JPG',
      'Payroll Reconciliation Nov 2003.xls',
      'Tender Bid Proposal - Final.doc',
      'budget_2004_draft.docx',
      'employee_SSNs.xlsx'
    ]);
  });

  it('a node view never shows deleted files, and a deleted file is not in its origin node view', () => {
    const docs = filterFiles(files, { node: 'docs' });
    expect(docs.every((f: any) => f.status === 'active')).toBe(true);
    expect(docs.some((f: any) => f.name === 'employee_SSNs.xlsx')).toBe(false);
  });

  it('macro-document beat: no timestomping (modified visibly after cutoff) and a clean pre-breach shadow', () => {
    const q4: any = files.find((f: any) => f.id === 'doc-q4');
    expect(q4.modified).toBeGreaterThan(cutoff); // the tell is the visible timestamp, not a hidden one
    expect(anomalies(q4, cutoff)).toContain('post-cutoff');
    const shadow = SHADOW_COPIES.find(s => s.fileId === 'doc-q4')!;
    expect(shadow.createdAt).toBeLessThan(cutoff);
    const diff = compareDocument(q4.text, shadow.text);
    expect(diff.macroDetected).toBe(true);
    expect(diff.removedLines.length).toBe(0); // the clean content is preserved, a macro is appended
  });

  it('overwritten work photo has a pre-breach shadow and a jumpscare preview', () => {
    const photo: any = files.find((f: any) => f.id === 'pic-team');
    expect(photo.preview.jumpscare).toBe(true);
    expect(photo.modified).toBeGreaterThan(cutoff);
    const shadow = SHADOW_COPIES.find(s => s.fileId === 'pic-team')!;
    expect(shadow.createdAt).toBeLessThan(cutoff);
    expect(shadow.size).toBeGreaterThan(photo.size); // current was overwritten with less data
  });

  it('disguised executable in uploads reads as MZ despite a .png name and an old (timestomped) date', () => {
    const header: any = files.find((f: any) => f.id === 'up-header');
    expect(header.modified).toBeLessThan(STORY.salvageStart); // evades the date filter
    expect(detectSignature(headBytes(header, 16))).toBe('MZ');
    expect(signatureMismatch(header)).toEqual({ expected: 'PNG', actual: 'MZ' });
    expect(anomalies(header, cutoff)).toContain('signature-mismatch');
  });

  it('disguised webshell is caught by its double extension', () => {
    const avatar: any = files.find((f: any) => f.id === 'up-avatar');
    expect(hasDoubleExtension(avatar.name)).toBe(true);
    expect(anomalies(avatar, cutoff)).toContain('double-extension');
  });

  it('every tree node has at least one active file', () => {
    for (const node of NODES) {
      expect(filterFiles(files, { node: node.id }).length).toBeGreaterThan(0);
    }
  });
});

describe('case list: site photos, invoices and office documents', () => {
  const files: any[] = EVIDENCE;
  const cutoff = STORY.cutoff;
  const invoices = files.filter((f: any) => f.preview?.imageKind === 'invoice');
  it('has two site folders of five photos each', () => {
    expect(files.filter((f: any) => f.dir.endsWith('2003-11-16 Site Inspection')).length).toBe(5);
    expect(files.filter((f: any) => f.dir.endsWith('2003-11-20 Exterior Handover')).length).toBe(5);
  });
  it('has eleven invoice folders with 77 photos, in the listed counts', () => {
    const dirs = [...new Set(invoices.map((f: any) => f.dir))];
    expect(dirs.length).toBe(11);
    expect(dirs.map(d => invoices.filter((f: any) => f.dir === d).length)).toEqual([7, 6, 8, 7, 6, 8, 9, 7, 6, 7, 6]);
    expect(invoices.length).toBe(77);
  });
  it('only the Paint and Hardware invoice folders fall in the 13 to 21 Nov window', () => {
    const inWindow = filterFiles(files, { node: 'all', from: STORY.salvageStart, to: STORY.salvageEnd }).filter((f: any) => f.preview?.imageKind === 'invoice');
    expect(inWindow.length).toBe(13);
    expect(new Set(inWindow.map((f: any) => f.dir.split('/').pop())).size).toBe(2);
  });
  it('overwritten site photos IMG_0733 and IMG_0784 have pre-breach shadows and jumpscare previews', () => {
    for (const id of ['pic-0733', 'pic-0784']) {
      const photo: any = files.find((f: any) => f.id === id);
      expect(photo.preview.jumpscare).toBe(true);
      expect(photo.modified).toBeGreaterThan(cutoff);
      expect(SHADOW_COPIES.find(s => s.fileId === id)!.createdAt).toBeLessThan(cutoff);
    }
  });
  it('IMG_0735.JPG is an MZ binary under a photo name, and IMG_0786.JPG and IMG_0769.JPG are deleted', () => {
    const trap: any = files.find((f: any) => f.id === 'pic-0735');
    expect(signatureMismatch(trap)).toEqual({ expected: 'JPEG', actual: 'MZ' });
    expect(files.find((f: any) => f.id === 'pic-0786').status).toBe('deleted');
    expect(files.find((f: any) => f.id === 'pic-0769').status).toBe('deleted');
  });
  it('Invoice Batch Approval.doc gets a macro after the cutoff, against a clean pre-breach shadow', () => {
    const batch: any = files.find((f: any) => f.id === 'doc-invoice-batch');
    expect(anomalies(batch, cutoff)).toContain('post-cutoff');
    const diff = compareDocument(batch.text, SHADOW_COPIES.find(s => s.fileId === 'doc-invoice-batch')!.text);
    expect(diff.macroDetected).toBe(true);
    expect(diff.removedLines.length).toBe(0);
  });
  it('Structural Safety Audit.doc is timestomped before the window and is an MZ binary', () => {
    const audit: any = files.find((f: any) => f.id === 'doc-structural');
    expect(audit.modified).toBeLessThan(STORY.salvageStart);
    expect(anomalies(audit, cutoff)).toContain('signature-mismatch');
  });
});

describe('Views > File Types > By Extension', () => {
  const files: any[] = EVIDENCE;

  it('lists the seven Autopsy-style categories in tree order', () => {
    expect(CATEGORIES).toEqual(['Images', 'Videos', 'Audio', 'Archives', 'Databases', 'Documents', 'Executable']);
  });

  it('judges a file by its LAST extension, so disguises list under what they claim', () => {
    expect(fileCategory('header_bg.png')).toBe('Images'); // really an MZ executable: the Hex tab catches it
    expect(fileCategory('avatar.jpg.php')).toBe('Executable'); // the real (last) extension
    expect(fileCategory('Client_Database_Backup.mdb')).toBe('Databases');
    expect(fileCategory('voicemail_nov18.wav')).toBe('Audio');
    expect(fileCategory('README')).toBeNull();
  });

  it('filters by category, including deleted files, and the counts add up', () => {
    const images = filterFiles(files, { node: 'all', category: 'Images' }).map((f: any) => f.name);
    expect(images).toEqual(expect.arrayContaining(['header_bg.png', 'office_party.jpg', 'product_shot.png', 'team_photo.jpg']));
    const databases = filterFiles(files, { node: 'all', category: 'Databases' });
    expect(databases.map((f: any) => f.name)).toEqual(['Client_Database_Backup.mdb']);
    expect(databases[0].status).toBe('deleted');
    const total = CATEGORIES.reduce((sum, c) => sum + filterFiles(files, { node: 'all', category: c }).length, 0);
    expect(total).toBe(files.length); // every file lands in exactly one category
  });

  it('every category the tree shows has a count (empty ones are 0, not missing)', () => {
    expect(filterFiles(files, { node: 'all', category: 'Videos' }).length).toBe(0);
    expect(filterFiles(files, { node: 'all', category: 'Archives' }).length).toBe(0);
  });
});

describe('File Metadata MIME info', () => {
  it('reports the extension and the MIME a name claims', () => {
    expect(extensionOf('avatar.jpg.php')).toBe('php');
    expect(extensionOf('noext')).toBe('');
    expect(mimeByExtension('header_bg.png')).toBe('image/png');
    expect(mimeByExtension('unknown.zzz')).toBeNull();
  });
});

describe('Chain of Custody report', () => {
  const file: any = EVIDENCE.find((f: any) => f.id === 'del-ssn');

  it('records the file id so Annotations can find its notes', () => {
    const rec = custodyRecord({ who: 'A', whenMs: STORY.cutoff, action: 'Evidence', file });
    expect(rec.fileId).toBe('del-ssn');
  });

  it('summarises Evidence and Quarantine items and lists the custody log with notes', () => {
    const records = [{ ...custodyRecord({ who: STORY.examiner, whenMs: STORY.cutoff, action: 'Evidence', file }), note: 'deleted during the intrusion' }];
    const report = buildCustodyReport({
      records,
      items: [{ tag: 'evidence', name: file.name, path: `${file.dir}/${file.name}`, size: file.size, modifiedMs: file.modified, md5: 'a'.repeat(32), sha1: 'b'.repeat(40) }],
      examiner: STORY.examiner,
      generatedMs: STORY.cutoff
    });
    expect(report).toContain('Chain of Custody Report');
    expect(report).toContain('DFIR Toolkit CD-R');
    expect(report).toMatch(/Evidence items\s+: 1/);
    expect(report).toMatch(/Quarantine items\s+: 0/);
    expect(report).toContain('[EVIDENCE] employee_SSNs.xlsx');
    expect(report).toMatch(/md5\s+a{32}/);
    expect(report).toContain('note: deleted during the intrusion');
  });

  it('says so when nothing is tagged', () => {
    const report = buildCustodyReport({ records: [], items: [], examiner: STORY.examiner, generatedMs: STORY.cutoff });
    expect(report).toContain('(none recorded as Evidence or Quarantine)');
  });
});

describe('tagging, custody and the export manifest', () => {
  it('tag counts reflect the bins', () => {
    const tags = new Map([
      ['a', 'restore'],
      ['b', 'restore'],
      ['c', 'evidence']
    ]);
    expect(tagCounts(tags)).toEqual({ restore: 2, quarantine: 0, evidence: 1 });
  });

  it('compareDocument reports identical documents as identical', () => {
    const diff = compareDocument('one\ntwo', 'one\ntwo');
    expect(diff.identical).toBe(true);
    expect(diff.macroDetected).toBe(false);
  });

  it('manifest lists each item with md5, sha1 and its source', () => {
    const manifest = buildManifest(
      [{ name: 'a.doc', path: 'C:/a.doc', size: 10, md5: 'a'.repeat(32), sha1: 'b'.repeat(40), source: 'Shadow Copy (clean, pre-breach)', modifiedMs: STORY.cutoff }],
      { examiner: STORY.examiner, generatedMs: STORY.cutoff }
    );
    expect(manifest).toContain('a.doc');
    expect(manifest).toMatch(/md5\s+a{32}/);
    expect(manifest).toMatch(/sha1\s+b{40}/);
    expect(manifest).toContain('Shadow Copy (clean, pre-breach)');
    expect(manifest).toContain('E:\\Recovered\\');
  });
});
