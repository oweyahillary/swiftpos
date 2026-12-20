/**
 * i18n.ts — ZapTill's translation engine: a key in, the words in the screen's language out (docs/SCOPE-MULTILINGUAL.md).
 *
 * Deliberately ours and tiny rather than a library: packages/core has no dependencies (it runs in the cloud, the
 * desktop's main process and three web builds), and what a POS needs is small —
 *
 *   t('pos.pay')                                → "Pay" / "ادفع"
 *   t('pos.items', { count: 3 })                → "3 items" / "3 عناصر"     (plural form chosen by Intl.PluralRules)
 *   t('shift.closedBy', { name: 'Amina' })      → "Closed by Amina"           ({name} filled in)
 *
 * Every catalogue ships inside the app (messages/*.ts), so a till in Arabic works with no internet, like everything else.
 *
 * Screens keep their English in word lists beside them (words/*.ts, `defineWords`): the same lookup, with the English
 * handed in by the screen instead of read from the English catalogue.
 *
 * Missing words never show a key to a cashier: the second language falls back to English, and English to the key's own
 * text only if a key was typed wrong — which the CI test (tests/i18n-foundation.test.mjs) refuses first.
 */

import { BASE_LANGUAGE, dirOf, type TextDirection } from './languages';

/**
 * One entry: plain words, or plural forms keyed by Intl.PluralRules category. `other` is required (every language has
 * it); Arabic uses all six (zero, one, two, few, many, other), English one + other, Kiswahili one + other.
 */
export type PluralEntry = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };
export type MessageEntry = string | PluralEntry;
export type MessageCatalogue = Readonly<Record<string, MessageEntry>>;

/** Values for the {placeholders}. `count` also picks the plural form. */
export type MessageVars = Readonly<Record<string, string | number>>;

export interface Translator {
  /** The language this translator speaks. */
  readonly lang: string;
  /** Its text direction — the screen sets <html dir> from it. */
  readonly dir: TextDirection;
  /**
   * The words for a key. `english` is the English for a key whose English lives beside its screen rather than in the
   * English catalogue (a screen's word list, words/*.ts — kept out of the POS's start-up chunk).
   */
  t(key: string, vars?: MessageVars, english?: MessageEntry): string;
  /** Does this language (not the fallback) have the key? For tests and the translation tooling. */
  has(key: string): boolean;
}

const PLACEHOLDER = /\{(\w+)\}/g;

/** Fill {name} placeholders. An unknown placeholder stays visible — a wrong word is better than a silent gap. */
export function interpolate(text: string, vars?: MessageVars): string {
  if (!vars) return text;
  return text.replace(PLACEHOLDER, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole);
}

/** The placeholder names an entry uses (every form of a plural) — the CI test checks each language uses the same. */
export function placeholdersOf(entry: MessageEntry): string[] {
  const forms = typeof entry === 'string' ? [entry] : Object.values(entry).filter((v): v is string => typeof v === 'string');
  const names = new Set<string>();
  for (const f of forms) for (const m of f.matchAll(PLACEHOLDER)) names.add(m[1]);
  return [...names].sort();
}

const pluralRulesCache = new Map<string, Intl.PluralRules>();
function pluralRules(lang: string): Intl.PluralRules {
  let r = pluralRulesCache.get(lang);
  if (!r) {
    try { r = new Intl.PluralRules(lang); } catch { r = new Intl.PluralRules(BASE_LANGUAGE); }
    pluralRulesCache.set(lang, r);
  }
  return r;
}

/** The form of an entry for this count in this language: its own category, else `other`. */
export function pluralForm(entry: PluralEntry, lang: string, count: number): string {
  // Arabic says "zero" in its own words; Intl only reports 'zero' for Arabic, so an explicit zero form wins for 0 anywhere.
  if (count === 0 && entry.zero !== undefined) return entry.zero;
  const cat = pluralRules(lang).select(count) as keyof PluralEntry;
  return entry[cat] ?? entry.other;
}

function render(entry: MessageEntry, lang: string, vars?: MessageVars): string {
  if (typeof entry === 'string') return interpolate(entry, vars);
  const count = typeof vars?.count === 'number' ? vars.count : Number(vars?.count ?? NaN);
  return interpolate(Number.isFinite(count) ? pluralForm(entry, lang, count) : entry.other, vars);
}

/**
 * A translator for one language over the catalogues. Lookup: the language's own words → English → the key itself.
 * `catalogues` must hold English; a language it lacks reads as English (dir still from the language catalogue — but
 * an unknown code is ltr).
 */
export function createTranslator(lang: string, catalogues: Readonly<Record<string, MessageCatalogue>>): Translator {
  const own = catalogues[lang];
  const base = catalogues[BASE_LANGUAGE] ?? {};
  const speaks = own ? lang : BASE_LANGUAGE;
  return {
    lang: speaks,
    dir: dirOf(speaks),
    t(key, vars, english) {
      const mine = own?.[key];
      if (mine !== undefined) return render(mine, speaks, vars);
      const fallback = base[key] ?? english;
      if (fallback !== undefined) return render(fallback, BASE_LANGUAGE, vars);
      return interpolate(key, vars);
    },
    has(key) { return own?.[key] !== undefined; },
  };
}
