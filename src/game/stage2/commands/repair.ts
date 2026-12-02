/** `sfc`, `chkdsk` and `bootrec`. Each repair is one sim action; the story rules decide what it costs (Shadow Copies). */
import { lower, rejectFlag, unknownFlag, type CommandDef, type CommandEnv } from './types';

export function repairCommands(env: CommandEnv): CommandDef[] {
  const sfc: CommandDef = {
    name: 'sfc',
    summary: 'check and repair protected system files',
    usage: 'sfc /scannow | sfc /verifyonly',
    run(ctx) {
      const args = ctx.argv.slice(1).map(lower);
      const bad = unknownFlag('sfc', args);
      if (bad) return rejectFlag(ctx, 'sfc', bad);
      const scan = args.includes('/scannow');
      if (!scan && !args.includes('/verifyonly')) {
        ctx.err('SFC [/SCANNOW] [/VERIFYONLY]\n\n/SCANNOW    Scans integrity of all protected system files and repairs files with problems when possible.\n/VERIFYONLY Scans integrity of all protected system files. No repair operation is performed.\n');
        return 1;
      }
      const broken = env.sim().damage.systemFiles;
      ctx.out('\nBeginning system scan.  This process will take some time.\n\nBeginning verification phase of system scan.\nVerification 100% complete.\n\n');
      if (!broken.length) {
        ctx.out('Windows Resource Protection did not find any integrity violations.\n');
        return 0;
      }
      if (!scan) {
        ctx.out(`Windows Resource Protection found ${broken.length} integrity violations. No repair was attempted.\n`);
        return 1;
      }
      const res = env.step({ t: 'repair/sfc' });
      if (!res.ok) {
        ctx.err(`Windows Resource Protection could not perform the requested operation. ${res.reason}\n`);
        return 1;
      }
      ctx.out('Windows Resource Protection found corrupt files and successfully repaired them.\n');
      return 0;
    },
  };

  const chkdsk: CommandDef = {
    name: 'chkdsk',
    summary: 'check a disk and fix errors',
    usage: 'chkdsk [drive:] [/f] [/r] [/x]',
    run(ctx) {
      const args = ctx.argv.slice(1);
      const bad = unknownFlag('chkdsk', args);
      if (bad) return rejectFlag(ctx, 'chkdsk', bad);
      const drive = (args.find((a) => /^[A-Za-z]:$/.test(a)) ?? 'C:').toUpperCase();
      const fix = args.some((a) => ['/f', '/r'].includes(lower(a)));
      const errors = drive === 'C:' ? env.sim().damage.diskErrors : 0;
      ctx.out(`The type of the file system is NTFS.\n\nCHKDSK is verifying files (stage 1 of 3)...\nCHKDSK is verifying indexes (stage 2 of 3)...\nCHKDSK is verifying security descriptors (stage 3 of 3)...\n\n`);
      if (!errors) {
        ctx.out('Windows has checked the file system and found no problems.\n');
        return 0;
      }
      if (!fix) {
        ctx.out(`Errors found.  ${errors} problems were found. CHKDSK cannot continue in read-only mode; run it with /f.\n`);
        return 1;
      }
      const res = env.step({ t: 'repair/chkdsk' });
      if (!res.ok) {
        ctx.err(`${res.reason}\n`);
        return 1;
      }
      ctx.out('Windows has made corrections to the file system.\n');
      return 0;
    },
  };

  const bootrec: CommandDef = {
    name: 'bootrec',
    summary: 'repair the boot record',
    usage: 'bootrec /fixmbr | /fixboot | /scanos | /rebuildbcd',
    run(ctx) {
      const args = ctx.argv.slice(1).map(lower);
      const bad = unknownFlag('bootrec', args);
      if (bad) return rejectFlag(ctx, 'bootrec', bad);
      const op = args[0];
      if (!op) {
        ctx.err('BOOTREC [/FIXMBR] [/FIXBOOT] [/SCANOS] [/REBUILDBCD]\n');
        return 1;
      }
      if (op === '/scanos' || op === '/rebuildbcd') {
        ctx.out('Scanning all disks for Windows installations.\n\nPlease wait, since this may take a while...\n\nSuccessfully scanned Windows installations.\nTotal identified Windows installations: 1\n[1]  C:\\WINDOWS\n');
        return 0;
      }
      const res = env.step({ t: 'repair/bootrec' });
      if (!res.ok) {
        ctx.err(`${res.reason}\n`);
        return 1;
      }
      ctx.out('The operation completed successfully.\n');
      return 0;
    },
  };

  return [sfc, chkdsk, bootrec];
}
