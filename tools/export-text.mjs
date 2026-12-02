// `npm run text:export`            print every Stage 2 line as readable markdown (English)
// `npm run text:export -- <lang>`  the same for another language file in src/game/stage2/text/
//
// The text lives in src/game/stage2/text/<lang>.json and nowhere else. This renders it next to the objective and
// bark structure so a writer can read it in order. Redirect the output to a file if you want to keep a copy:
//   npm run text:export > /tmp/stage2-text.md
import { createServer } from 'vite';

const locale = process.argv[2] ?? 'en';
const loader = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { renderTextReference } = await loader.ssrLoadModule('/src/game/stage2/text/reference.ts');
  process.stdout.write(renderTextReference(locale));
} finally {
  await loader.close();
}
