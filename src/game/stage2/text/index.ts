/**
 * String tables for the Stage 2 HUD (narration, banner titles, tracker goals, hints, barks).
 *
 * One flat JSON file per language in this folder; code asks for text by key and gets it with the story's names
 * filled in. A placeholder is `{name}`; `{{` and `}}` are literal braces. The parameters come from the story
 * file (`params.ts`), so the text follows the story data when a name changes.
 */
import en from './en.json';

export type TextTable = Readonly<Record<string, string>>;

export const TEXT_TABLES: Readonly<Record<string, TextTable>> = { en };
export const DEFAULT_LOCALE = 'en';

const PLACEHOLDER = /\{\{|\}\}|\{([A-Za-z][A-Za-z0-9]*)\}/g;

/** The placeholder names a template uses, in order of appearance, without duplicates. */
export function placeholdersOf(template: string): string[] {
  const names: string[] = [];
  for (const m of template.matchAll(PLACEHOLDER)) if (m[1] && !names.includes(m[1])) names.push(m[1]);
  return names;
}

/** Fill `{name}` placeholders. An unknown name stays as written and is reported through `onMissing`. */
export function formatText(template: string, params: Readonly<Record<string, string>>, onMissing?: (name: string) => void): string {
  return template.replace(PLACEHOLDER, (whole, name: string | undefined) => {
    if (whole === '{{') return '{';
    if (whole === '}}') return '}';
    if (name !== undefined && Object.prototype.hasOwnProperty.call(params, name)) return params[name]!;
    if (name !== undefined) onMissing?.(name);
    return whole;
  });
}

export interface Text {
  readonly locale: string;
  has(key: string): boolean;
  /** The formatted text, or the key itself (reported once) when it is missing. */
  get(key: string): string;
}

export interface TextOptions {
  locale?: string;
  tables?: Readonly<Record<string, TextTable>>;
  /** Called once per missing key or placeholder. Defaults to a console warning. */
  onProblem?: (message: string) => void;
}

export function createText(params: Readonly<Record<string, string>>, opts: TextOptions = {}): Text {
  const locale = opts.locale ?? DEFAULT_LOCALE;
  const tables = opts.tables ?? TEXT_TABLES;
  const table = tables[locale] ?? tables[DEFAULT_LOCALE] ?? {};
  const fallback = tables[DEFAULT_LOCALE] ?? {};
  const report = opts.onProblem ?? ((m: string) => console.warn(m));
  const seen = new Set<string>();
  const once = (message: string) => {
    if (seen.has(message)) return;
    seen.add(message);
    report(message);
  };
  return {
    locale,
    has: (key) => Object.prototype.hasOwnProperty.call(table, key) || Object.prototype.hasOwnProperty.call(fallback, key),
    get(key) {
      const template = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback[key];
      if (template === undefined) {
        once(`Missing text key "${key}" for locale "${locale}".`);
        return key;
      }
      return formatText(template, params, (name) => once(`Text key "${key}" uses an unknown placeholder {${name}}.`));
    },
  };
}
