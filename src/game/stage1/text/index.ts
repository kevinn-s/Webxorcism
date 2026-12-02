/**
 * Stage 1 string table, loaded with the same loader as Stage 2 (placeholders are `{name}`). Code asks for text by
 * key only; the words are in `en.json` for the author to edit.
 */
import { createText, formatText, placeholdersOf, type Text, type TextTable } from '../../stage2/text';
import en from './en.json';

export const STAGE1_TABLES: Readonly<Record<string, TextTable>> = { en };

/** Text with per-call parameters: `stage1Text('rm.held', { path: '/var/www/html' })`. */
export function stage1Text(key: string, params: Readonly<Record<string, string>> = {}): string {
  const template = (en as Record<string, string>)[key];
  if (template === undefined) throw new Error(`Missing Stage 1 text key "${key}"`);
  return formatText(template, params);
}

export function stage1TextObject(params: Readonly<Record<string, string>> = {}): Text {
  return createText(params, { tables: STAGE1_TABLES });
}

export { placeholdersOf };

/** How a QTA key is named on the prompt: `' '` is SPACE, a letter is upper case, anything else as the browser names it. */
export function qtaKeyLabel(key: string): string {
  if (key === ' ') return stage1Text('qta.key.space');
  return key.length === 1 ? key.toUpperCase() : key;
}

/** How many malware replies the table holds (`malware.reply.1` to `malware.reply.N`). */
export const MALWARE_REPLY_COUNT = Object.keys(en).filter((k) => /^malware\.reply\.\d+$/.test(k)).length;
