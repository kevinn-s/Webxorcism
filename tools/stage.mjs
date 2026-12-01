// `npm run stage`            list every checkpoint (id, title, summary) and exit
// `npm run stage -- <id>`    start the dev server and open /?stage=<id>
// Unknown id: exit 1 and show the list (Core Req 13.7).
//
// The checkpoint list is TypeScript, so it is loaded through Vite's SSR module loader rather than a separate
// TypeScript runner. (Core design names this tools/stage.ts; .mjs avoids adding tsx as a dependency.)
import { createServer } from 'vite';

const id = process.argv[2];
const loader = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
let list;
try {
  ({ CHECKPOINTS: list } = await loader.ssrLoadModule('/src/game/checkpoints.ts'));
} finally {
  await loader.close();
}

const print = () => {
  const w = Math.max(...list.map((c) => c.id.length));
  const t = Math.max(...list.map((c) => c.title.length));
  for (const c of list) console.log(`${c.id.padEnd(w)}  ${c.title.padEnd(t)}  ${c.summary}`);
};

if (!id) {
  print();
  process.exit(0);
}
if (!list.some((c) => c.id === id)) {
  console.error(`Unknown checkpoint: ${id}\n`);
  print();
  process.exit(1);
}

const server = await createServer({ server: { open: `/?stage=${encodeURIComponent(id)}` } });
await server.listen();
server.printUrls();
console.log(`\nStage jump: ${server.resolvedUrls?.local?.[0] ?? ''}?stage=${id}`);
