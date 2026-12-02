/**
 * A readable copy of every Stage 2 line, rendered from the string table and the structure files. It is generated
 * (`npm run text:export`), never edited and never committed, so `en.json` stays the one source of truth.
 */
import { BARKS, GENERIC_BARKS, NEUTRAL_BARK_KEYS } from '../barks';
import { OBJECTIVES } from '../objectives';
import { createText } from './index';
import { stage2Params } from './params';

export function renderTextReference(locale = 'en'): string {
  const t = createText(stage2Params(), { locale });
  const out: string[] = [`# Stage 2 text (${locale})`, '', 'Generated from `src/game/stage2/text/' + locale + '.json`. Edit that file, not this one.', ''];

  for (const o of OBJECTIVES) {
    out.push(`## ${o.id}: ${t.get(o.text.title)}`, '', `Narration: "${t.get(o.text.narration)}"`);
    if (o.text.outro) out.push('', `Closing line: "${t.get(o.text.outro)}"`);
    for (const item of o.items) {
      out.push('', `### ${item.id} (${item.kind}${item.dependsOn ? `, after ${item.dependsOn.join(', ')}` : ''})`, '', `Goal: ${t.get(item.text.goal)}`, '');
      item.text.hints.forEach((key, i) => out.push(`${i + 1}. ${t.get(key)}`));
    }
    out.push('');
  }

  out.push('## Barks', '', '| Action | Records | Detail | Outcome | Line |', '|---|---|---|---|---|');
  for (const b of BARKS) out.push(`| ${b.action} | ${b.records.join(', ')} | ${(b.detail ?? []).join(', ')} | ${b.outcome} | ${t.get(b.key)} |`);
  out.push('', '### Generic fallbacks', '', '| Action | Outcome | Line |', '|---|---|---|');
  for (const g of GENERIC_BARKS) out.push(`| ${g.action} | ${g.outcome} | ${t.get(g.key)} |`);
  out.push('', '### Neutral variants', '');
  NEUTRAL_BARK_KEYS.forEach((key, i) => out.push(`${i + 1}. ${t.get(key)}`));
  out.push('');
  return out.join('\n');
}
