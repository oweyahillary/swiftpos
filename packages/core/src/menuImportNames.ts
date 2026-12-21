/**
 * The menu upload's second-language columns (multilingual round 2, R2.1 — docs/SCOPE-MULTILINGUAL.md §8).
 *
 * The spreadsheet names each column after the business's OWN second language — `name_arabic`, `category_arabic`,
 * `menu_arabic` on the Products tab and `group_arabic`, `option_arabic` on Upgrades & Spices (`name_kiswahili` … for a
 * Kiswahili business). A neutral `name_second` (…_second) works for anyone building their own file. Before the rows go to
 * the cloud they are turned into the neutral keys the cloud reads (`name_second`, `category_second`, `menu_second`,
 * `group_second`, `option_second`).
 *
 * A column for ANOTHER language is refused with a clear message (a French column in an Arabic business's file would
 * otherwise load French names as if they were Arabic), and so is any language column while the business has no second
 * language in force. Cells: blank = leave that name alone; DELETE = clear it (the cloud reads the word).
 *
 * Pure: the dashboard's upload screen and its template use it; tests pin it.
 */
import { BASE_LANGUAGE, LANGUAGES, languageInfo } from './languages';

/** The fields that carry a second-language name, per tab. */
export const SECOND_NAME_FIELDS = ['name', 'category', 'menu', 'group', 'option'] as const;
export type SecondNameField = (typeof SECOND_NAME_FIELDS)[number];

/** The neutral key the cloud reads for a field: name → name_second. */
export const secondKey = (field: SecondNameField): string => `${field}_second`;

/** The column a template writes for a field in a language: name → name_arabic. */
export function languageColumn(field: SecondNameField, code: string): string {
  const info = languageInfo(code);
  return `${field}_${(info?.english ?? code).toLowerCase()}`;
}

/**
 * Words after `name_` that name a language — ZapTill's own (code, English name, other spellings) and common others a
 * client might type, so `name_french` is refused by name rather than silently ignored.
 */
const OTHER_LANGUAGE_WORDS = [
  'french', 'somali', 'amharic', 'hindi', 'gujarati', 'chinese', 'mandarin', 'urdu', 'spanish', 'portuguese', 'german',
  'italian', 'turkish', 'persian', 'farsi', 'russian', 'japanese', 'korean', 'hebrew', 'oromo', 'tigrinya', 'luganda',
  'kinyarwanda', 'lingala', 'hausa', 'yoruba', 'igbo', 'zulu',
];

/** Which language a column's ending names: a ZapTill code, 'other:<word>' for one ZapTill lacks, or null (not a language). */
export function columnLanguage(ending: string): string | null {
  const e = ending.trim().toLowerCase();
  if (!e) return null;
  for (const l of LANGUAGES) {
    if (e === l.code || e === l.english.toLowerCase() || (l.aliases ?? []).includes(e)) return l.code;
  }
  return OTHER_LANGUAGE_WORDS.includes(e) ? `other:${e}` : null;
}

const COLUMN = /^(name|category|menu|group|option)_([a-z]+)$/;

export interface SecondColumnsResult {
  rows: Record<string, unknown>[];
  /** File-level problems (a wrong-language column): the tab is not uploaded until they are fixed. */
  errors: string[];
}

/**
 * The rows with their language columns turned into the neutral keys. `second` = the business's second language in force
 * (null = none). `languageName` names a code for the messages (the screen's own words; English by default).
 */
export function mapSecondNameColumns(
  rows: readonly Record<string, unknown>[],
  second: string | null,
  languageName: (code: string) => string = (c) => languageInfo(c)?.english ?? c,
): SecondColumnsResult {
  const columns = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) columns.add(k);
  const rename = new Map<string, string>();
  const errors: string[] = [];
  for (const col of columns) {
    const m = COLUMN.exec(col);
    if (!m) continue;
    const field = m[1] as SecondNameField;
    const ending = m[2];
    if (ending === 'second') {
      if (!second) errors.push(`Column "${col}": this business has no second language switched on.`);
      continue;   // already the neutral key
    }
    const lang = columnLanguage(ending);
    if (lang === null) continue;   // not a language (category_name, menu_id …)
    if (lang === BASE_LANGUAGE) { errors.push(`Column "${col}": English names go in the "${field}" column.`); continue; }
    const named = lang.startsWith('other:') ? lang.slice(6).replace(/^./, (c) => c.toUpperCase()) : languageName(lang);
    if (!second) { errors.push(`Column "${col}": this business has no second language switched on, so ${named} names cannot be uploaded.`); continue; }
    if (lang !== second) {
      errors.push(`Column "${col}": this business's second language is ${languageName(second)}, not ${named}. Use "${languageColumn(field, second)}".`);
      continue;
    }
    rename.set(col, secondKey(field));
  }
  if (errors.length > 0) return { rows: rows.map((r) => ({ ...r })), errors };
  return {
    rows: rows.map((r) => {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r)) o[rename.get(k) ?? k] = v;
      return o;
    }),
    errors,
  };
}

/** A second-name cell as the cloud reads it: undefined = leave alone (blank / absent), null = clear (DELETE), else the text. */
export function secondNameCell(v: unknown): string | null | undefined {
  if (v === undefined || v === null) return undefined;
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  return s.toUpperCase() === 'DELETE' ? null : s;
}
