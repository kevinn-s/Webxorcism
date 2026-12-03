/** The boot screens' text (the F8 prompt, the Advanced Options menu, the key legend), for the author to edit. */
import { formatText } from '../../stage2/text';
import en from './en.json';

export const BOOT_TEXT: Readonly<Record<string, string>> = en;

export function bootText(key: string, params: Readonly<Record<string, string>> = {}): string {
  const template = BOOT_TEXT[key];
  if (template === undefined) throw new Error(`Missing boot text key "${key}"`);
  return formatText(template, params);
}
