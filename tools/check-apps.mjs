// Syntax-checks every JavaScript file under apps/ (the same check upstream runs for its own packages),
// then verifies that every relative import resolves to a real file.
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve('apps');
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory() && entry.name !== 'node_modules') await walk(path);
    else if (entry.isFile() && /\.m?js$/.test(entry.name)) files.push(path);
  }
}
await walk(root);

let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status) {
    failed++;
    console.error(`SYNTAX  ${relative(process.cwd(), file)}\n${result.stderr}`);
  }
  const source = await readFile(file, 'utf8');
  for (const match of source.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = resolve(dirname(file), match[1]);
    try {
      if (!(await stat(target)).isFile()) throw new Error('not a file');
    } catch {
      failed++;
      console.error(`IMPORT  ${relative(process.cwd(), file)} -> ${match[1]} does not exist`);
    }
  }
}
console.log(failed ? `${failed} problem(s) in ${files.length} files` : `Checked ${files.length} JavaScript files under apps/: syntax and relative imports OK.`);
process.exit(failed ? 1 : 0);
