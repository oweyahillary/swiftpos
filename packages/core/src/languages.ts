/**
 * languages.ts — which languages ZapTill speaks, and the business settings that choose them. ONE file for the catalogue,
 * the setting keys, the cloud's checks and the readers every app uses (docs/SCOPE-MULTILINGUAL.md).
 *
 * Owner, 2026-12-19/20:
 *   - "let the client select the language … we should not hard limit english and arabic" — launch: English + Arabic
 *     (first) + Kiswahili; more languages later (an entry here + a messages file; no screen changes).
 *   - "leave it as a feature on the admin panel i can switch it on or off" — the admin portal's `multilingual` POS switch
 *     (posFeatures.ts). Off: English only everywhere, whatever the settings below say (secondLanguageIn).
 *   - "whole business but a till can … toggle between english and the second language i.e the whole system can be in
 *     arabic but a single till can operate in english or vice versa" — ONE second language per business, a business-wide
 *     DEFAULT screen language, and each till (each dashboard user) keeps its own choice when it toggles.
 *   - "each receipt should be independent i.e customer can be english, dispatcher and kitchen arabic" — the customer
 *     receipt, the kitchen / order ticket and the dispatch ticket each print in English, the second language, or both.
 *
 * Settings (business_settings, no migration — they ride /api/pos/init like the receipt text). Change-log topics come from
 * migration 151's key rules: `second_language` and `default_language` fall to setup; `receipt_languages` is a receipt_*
 * key (look). Absent = nothing changes: no second language, English screens, English printouts.
 *
 * Pure: no imports. Used by the cloud (routes/business.ts check, routes/pos.ts init), the desktop POS (main caches the
 * settings; the renderer switches) and the web dashboard (Settings › Business, the web POS, the Android Shop POS).
 */

/** Text direction of a language. */
export type TextDirection = 'ltr' | 'rtl';

/**
 * How finished a language's words are. 'draft' = written, not yet checked by a native speaker (the client's own reviewer
 * for Arabic): the owner's picker marks it. Flip to 'ready' after the review.
 */
export type TranslationStatus = 'ready' | 'draft';

export interface LanguageInfo {
  /** BCP-47 code — also the code Intl (plurals, dates) understands. */
  code: string;
  /** The name in English, for logs and the admin portal. */
  english: string;
  /** The name in the language itself — what a cashier recognises on the toggle. */
  native: string;
  dir: TextDirection;
  /**
   * Latin script: a thermal printer prints it as plain text. Anything else (Arabic …) the printer's own fonts cannot
   * draw — those lines print as an image (shared/printing raster), phase 2.
   */
  latinScript: boolean;
  status: TranslationStatus;
  /** Other spellings of its English name a person may type (a spreadsheet column "name_swahili"). */
  aliases?: readonly string[];
}

/** English — the base. Always present, never the "second" language. */
export const BASE_LANGUAGE = 'en';

/** Every language with a full messages file. Order = the owner's list (Arabic first: owner, 2026-12-20). */
export const LANGUAGES: readonly LanguageInfo[] = [
  { code: 'en', english: 'English',   native: 'English',   dir: 'ltr', latinScript: true,  status: 'ready' },
  { code: 'ar', english: 'Arabic',    native: 'العربية',    dir: 'rtl', latinScript: false, status: 'draft' },
  { code: 'sw', english: 'Kiswahili', native: 'Kiswahili', dir: 'ltr', latinScript: true,  status: 'draft', aliases: ['swahili'] },
];

/**
 * The phone's own language, when ZapTill has it and it is not English (an Android tablet before it joins a business:
 * no business language is known yet). `locales` is navigator.languages, most wanted first ('sw-KE', 'ar-EG', 'en-GB').
 */
export function deviceSecondLanguage(locales: readonly string[] | null | undefined): string | null {
  for (const raw of locales ?? []) {
    const code = String(raw ?? '').trim().toLowerCase().split(/[-_]/)[0];
    if (code === BASE_LANGUAGE) return null;
    if (LANGUAGES.some((l) => l.code === code)) return code;
  }
  return null;
}

/** The entry for a code, or null when ZapTill does not have that language. */
export function languageInfo(code: unknown): LanguageInfo | null {
  const c = typeof code === 'string' ? code.trim().toLowerCase() : '';
  return LANGUAGES.find((l) => l.code === c) ?? null;
}

/** ltr for anything unknown — the safe reading of a garbled value. */
export function dirOf(code: unknown): TextDirection {
  return languageInfo(code)?.dir ?? 'ltr';
}

/** The languages the owner may choose as the SECOND one (every language but English). */
export function secondLanguageChoices(): readonly LanguageInfo[] {
  return LANGUAGES.filter((l) => l.code !== BASE_LANGUAGE);
}

/** The admin portal's switch (posFeatures.ts) — off unless ZapTill turns it on for the client. */
export const MULTILINGUAL_FEATURE = 'multilingual';

// ── The business's second language ───────────────────────────────────────────────────────────────────────────────

/** The business_settings key. */
export const SECOND_LANGUAGE_KEY = 'second_language';

/**
 * The cloud's check: the value to store — a language code, or '' for "none" (the owner turning it off) — or null when
 * it is not acceptable (unknown code, English itself): refused, never stored.
 */
export function secondLanguageSettingValue(raw: unknown): string | null {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (v === '' || v === 'none') return '';
  if (v === BASE_LANGUAGE) return null;
  return languageInfo(v) ? v : null;
}

/** The stored second language, or null (none chosen, cleared, or a code this build lacks). */
export function secondLanguageOf(raw: unknown): string | null {
  const v = secondLanguageSettingValue(raw);
  return v ? v : null;
}

/**
 * The second language IN FORCE: the stored one, only while the admin portal's switch is on. Every screen and printout
 * reads this — so switching the feature off returns the whole business to English at once, settings kept for later.
 */
export function secondLanguageIn(features: Partial<Record<string, unknown>> | null | undefined, raw: unknown): string | null {
  return features?.[MULTILINGUAL_FEATURE] === true ? secondLanguageOf(raw) : null;
}

// ── The language the menu's second names are in (multilingual round 2, docs/SCOPE-MULTILINGUAL.md §8 R2.2) ─────────

/**
 * The business_settings key the cloud keeps (never written by a client): the last second language chosen, so it knows
 * which language the typed menu names are in even after the owner sets "none" in between.
 */
export const MENU_NAMES_LANGUAGE_KEY = 'menu_names_language';

/**
 * Does saving `next` as the second language need the owner to confirm clearing the menu's second names first?
 * A business's names are always in its current second language: changing to another language while `count` names exist
 * would show them as the wrong language, so the cloud asks (and clears once confirmed). "None" ('') never asks — the
 * names are kept for when a language is chosen again. `namesLanguage` = the language the names are in (null = unknown:
 * names from before this rule — asked about too, never silently shown under a new language).
 */
export function secondLanguageChangeNeedsClear(next: string, namesLanguage: string | null, count: number): boolean {
  return next !== '' && count > 0 && namesLanguage !== next;
}

// ── The business's name in its second language (client, 2026-12-21) ─────────────────────────────────────────────────

/**
 * A client's menu shows its name in Arabic above the English one, under the logo ("اليمن للمندي" over "AL YEMEN AL MANDI");
 * they asked for the same in ZapTill. The owner types it in Settings › Branding; where it shows beside the English name
 * is the owner's name order (below). Typed text, never translated. '' = none. The key starts business_ so a change reaches every POS by the look topic (sync_setting_topic).
 */
export const BUSINESS_NAME_SECOND_KEY = 'business_name_second';
export const BUSINESS_NAME_SECOND_MAX = 120;

/** The cloud's check: the cleaned name to store ('' = none), or null when it is too long to keep. */
export function businessNameSecondSettingValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return '';
  if (typeof raw !== 'string') return null;
  const v = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return v.length > BUSINESS_NAME_SECOND_MAX ? null : v;
}

/**
 * The name to SHOW: only while a second language is in force (`second` from secondLanguageIn — the admin portal's switch
 * applied), so turning languages off returns the screens and the receipt to the English name alone. null = show none.
 */
export function businessNameSecondIn(second: string | null, raw: unknown): string | null {
  if (!second) return null;
  const v = businessNameSecondSettingValue(raw);
  return v ? v : null;
}

// ── The order the business's names show in (owner, 2026-12-21) ───────────────────────────────────────────────────────

/**
 * Owner, 2026-12-21: "under branding the client can choose if they want their name … in english or the second language,
 * he can choose to have them both … they can choose in which order they want it to appear"; and, because a logo can
 * already carry both names, "Logo only". ONE order for every screen (PIN and lock screens, the POS sign-in, the receipt
 * view) and the printed receipt ("They should share the name order"). Set in Settings › Branding while a second language
 * is in force; the key starts business_ so a change reaches every POS by the look topic (sync_setting_topic).
 *
 *   second_first   the second-language name above the English one (the default — what the client asked for first)
 *   english_first  the English name above the second-language one
 *   english_only   the English name alone
 *   second_only    the second-language name alone
 *   logo_only      no name: the logo carries it
 */
export const BUSINESS_NAME_ORDER_KEY = 'business_name_order';
export const BUSINESS_NAME_ORDERS = ['second_first', 'english_first', 'english_only', 'second_only', 'logo_only'] as const;
export type BusinessNameOrder = typeof BUSINESS_NAME_ORDERS[number];
export const DEFAULT_BUSINESS_NAME_ORDER: BusinessNameOrder = 'second_first';

const isNameOrder = (v: unknown): v is BusinessNameOrder =>
  typeof v === 'string' && (BUSINESS_NAME_ORDERS as readonly string[]).includes(v);

/** The cloud's check: the order to store ('' or nothing = the default), or null when it is not one of the five. */
export function businessNameOrderSettingValue(raw: unknown): BusinessNameOrder | null {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_BUSINESS_NAME_ORDER;
  return isNameOrder(raw) ? raw : null;
}

/** The order a reader uses: anything unknown (an older cloud, a garbled value) is the default. */
export function businessNameOrderOf(raw: unknown): BusinessNameOrder {
  return isNameOrder(raw) ? raw : DEFAULT_BUSINESS_NAME_ORDER;
}

/** One name line, top to bottom. `english` marks the business's own (English) name — printer text on a receipt. */
export type BusinessNameLine = { text: string; lang: string; dir: TextDirection; english: boolean };

/**
 * The names to show, top to bottom, for every screen and the receipt.
 *
 *   english   the business's name (businesses.name)
 *   second    the language in force (secondLanguageIn — null while languages are off)
 *   shown     the name in that language (businessNameSecondIn — null when none is typed)
 *   hasLogo   a client logo shows here (on a receipt: a logo is printed)
 *
 * Never leaves the business unnamed by mistake: "Logo only" without a logo, or a second-language order without a
 * second-language name, falls back — to both names (the default order), or to the English name alone.
 */
export function businessNameLines(input: {
  order: unknown; english: string; second: string | null; shown: string | null | undefined; hasLogo: boolean;
}): BusinessNameLine[] {
  const order = businessNameOrderOf(input.order);
  if (order === 'logo_only' && input.hasLogo) return [];
  const en: BusinessNameLine = { text: input.english, lang: 'en', dir: 'ltr', english: true };
  const other: BusinessNameLine | null = input.second && input.shown
    ? { text: input.shown, lang: input.second, dir: dirOf(input.second), english: false } : null;
  if (!other) return input.english ? [en] : [];
  switch (order) {
    case 'english_only': return [en];
    case 'second_only': return [other];
    case 'english_first': return [en, other];
    default: return [other, en];   // second_first, and logo_only with no logo to carry the name
  }
}

// ── The business's default screen language ───────────────────────────────────────────────────────────────────────

/** The business_settings key: what a till (or dashboard user) shows until it chooses for itself. */
export const DEFAULT_LANGUAGE_KEY = 'default_language';

/** 'en' — English; 'second' — the second language ("the whole system can be in arabic"). */
export const DEFAULT_LANGUAGE_MODES = ['en', 'second'] as const;
export type DefaultLanguageMode = (typeof DEFAULT_LANGUAGE_MODES)[number];

/** The cloud's check: the mode to store, or null when it is not one of the two. */
export function defaultLanguageSettingValue(raw: unknown): DefaultLanguageMode | null {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return (DEFAULT_LANGUAGE_MODES as readonly string[]).includes(v) ? (v as DefaultLanguageMode) : null;
}

/** The reader: anything unknown (absent, garbled) is English. */
export function defaultLanguageOf(raw: unknown): DefaultLanguageMode {
  return defaultLanguageSettingValue(raw) ?? 'en';
}

/**
 * Where a web POS / Shop POS keeps the business's languages as /api/pos/init last said them (the dashboard's
 * lib/posLanguageCache.ts writes it), and the event it raises on a change — the Shop POS's own screens (the PIN pad, its
 * strips) read the same, so they speak the POS's language before anyone signs in, offline too.
 */
export const POS_LANGUAGES_CACHE_KEY = 'zaptill.pos.languages';
export const POS_LANGUAGES_EVENT = 'zaptill:pos-languages';

// ── One screen (a till, a dashboard user) ────────────────────────────────────────────────────────────────────────

/**
 * The language a screen shows: its own saved choice when that is English or the business's second language; with no
 * (usable) choice, the business default. A choice saved while the owner had another second language — or none — no
 * longer counts, so a till never shows a language the business has stopped using.
 */
export function activeLanguage(choice: unknown, second: string | null, businessDefault: DefaultLanguageMode = 'en'): string {
  if (!second) return BASE_LANGUAGE;
  const c = typeof choice === 'string' ? choice.trim().toLowerCase() : '';
  if (c === second || c === BASE_LANGUAGE) return c;
  return businessDefault === 'second' ? second : BASE_LANGUAGE;
}

/** The other language of the toggle — what one tap switches to. */
export function toggledLanguage(current: string, second: string | null): string {
  if (!second) return BASE_LANGUAGE;
  return current === second ? BASE_LANGUAGE : second;
}

// ── What each printout prints in ─────────────────────────────────────────────────────────────────────────────────

/** The business_settings key (a receipt_* key: the change log's 'look' topic, as the header and footer). */
export const PRINT_LANGUAGES_KEY = 'receipt_languages';

/** The printouts, each with its own language: the customer's receipt, the kitchen / order ticket, the dispatch ticket. */
export const PRINT_DOCUMENTS = ['receipt', 'kitchen', 'dispatch'] as const;
export type PrintDocument = (typeof PRINT_DOCUMENTS)[number];

/** 'en' — English only; 'second' — the second language only; 'both' — each line in English with the second under it. */
export const PRINT_LANGUAGE_MODES = ['en', 'second', 'both'] as const;
export type PrintLanguageMode = (typeof PRINT_LANGUAGE_MODES)[number];
export type PrintLanguages = Record<PrintDocument, PrintLanguageMode>;

/** No choice made: everything in English, exactly as every printout prints today. */
export const ENGLISH_PRINTOUTS: Readonly<PrintLanguages> = { receipt: 'en', kitchen: 'en', dispatch: 'en' };

function modeOf(v: unknown): PrintLanguageMode | null {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return (PRINT_LANGUAGE_MODES as readonly string[]).includes(s) ? (s as PrintLanguageMode) : null;
}

function parseObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

/**
 * The cloud's check: the JSON to store — every printout with a valid mode (a printout left out is English) — or null
 * when it is not an object or a mode is not one of the three (refused, never stored).
 */
export function printLanguagesSettingValue(raw: unknown): string | null {
  const o = parseObject(raw);
  if (!o) return null;
  const out: PrintLanguages = { ...ENGLISH_PRINTOUTS };
  for (const [k, v] of Object.entries(o)) {
    if (!(PRINT_DOCUMENTS as readonly string[]).includes(k)) return null;
    const m = modeOf(v);
    if (!m) return null;
    out[k as PrintDocument] = m;
  }
  return JSON.stringify(out);
}

/** The stored modes as written (no second language applied) — every printout present; anything unreadable is English. */
export function printLanguagesStored(raw: unknown): PrintLanguages {
  const o = parseObject(raw);
  const out: PrintLanguages = { ...ENGLISH_PRINTOUTS };
  if (!o) return out;
  for (const d of PRINT_DOCUMENTS) out[d] = modeOf(o[d]) ?? 'en';
  return out;
}

/**
 * The languages one printout prints, in print order. Without a second language (none chosen, or the admin switch off)
 * only English, whatever was stored — a mode naming a language that is no longer in force must not print an empty half.
 */
export function printLanguagesFor(doc: PrintDocument, modes: PrintLanguages, second: string | null): string[] {
  const mode = modes[doc] ?? 'en';
  if (!second || mode === 'en') return [BASE_LANGUAGE];
  if (mode === 'second') return [second];
  return [BASE_LANGUAGE, second];
}

/** Who may choose the business's languages: the business settings holder (the owner, a General Manager). */
export const LANGUAGE_SETTING_PERMISSION = 'settings.business';
