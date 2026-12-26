/**
 * noticeWords.ts — a client notice's words in a language (multilingual phase 5 part A). PURE (no database, no network):
 * the email builders (jobs/ownerEmails.ts, lib/cloudPlanEmail.ts …) import it and a test reads exactly what is sent.
 * Whose language it is: lib/noticeLanguage.ts.
 */
import { createTranslator, type Translator } from '@zaptill/core/i18n';
import { CATALOGUES } from '@zaptill/core/messages/all';
import { sayWith, type Say, type WordEntries, type WordSet } from '@zaptill/core/words/define';
import { sayPhrase } from '@zaptill/core/words/server/screen/say';
import type { Phrase } from '@zaptill/core/words/server/screen/phrase';
import { dirOf, languageInfo, BASE_LANGUAGE, type TextDirection } from '@zaptill/core/languages';
import { formatInTimeZone } from 'date-fns-tz';

// ── the words ──────────────────────────────────────────────────────────────────────────────────────────────────────

const translators = new Map<string, Translator>();
function translator(lang: string): Translator {
  let t = translators.get(lang);
  if (!t) { t = createTranslator(lang, CATALOGUES); translators.set(lang, t); }
  return t;
}

/** A list's words in a language (English for any word not translated yet; an unknown language reads as English). */
export function wordsIn<E extends WordEntries>(set: WordSet<string, E>, lang: string | null | undefined): Say<E> {
  return sayWith(set, translator(languageInfo(lang)?.code ?? BASE_LANGUAGE).t);
}

/**
 * A sentence the cloud keeps as a phrase (a Watch-list alert's, @zaptill/core/words/server/screen/lossMsg), said in a
 * language — for what is written for one reader (the bell, an email). Null: no phrase, or a key this build does not know;
 * the caller then uses the English it stored.
 */
export function phraseIn(p: Phrase | null | undefined, lang: string | null | undefined): string | null {
  return sayPhrase(p, translator(languageInfo(lang)?.code ?? BASE_LANGUAGE).t);
}

/** The direction an email in this language is laid out in (Arabic: right to left). */
export function noticeDir(lang: string | null | undefined): TextDirection {
  return dirOf(lang ?? BASE_LANGUAGE);
}

/** Intl's locale for a language, always with Western digits (0–9) — amounts and dates never in another script's digits. */
const intlLocale = (lang: string) => `${lang}-u-nu-latn`;

/**
 * A date as an email writes it, in Nairobi time. English: exactly as before (date-fns patterns); another language: the
 * same parts in its own words (Intl — the month and weekday names), Western digits.
 *   'day'    "Thursday, 24 December"   'short'  "24 Dec"   'stamp'  "24 Dec 21:05"   'full'  "24 Dec 2026"
 */
export function noticeDate(lang: string | null | undefined, at: Date, kind: 'day' | 'short' | 'stamp' | 'full', timeZone = 'Africa/Nairobi'): string {
  const l = languageInfo(lang)?.code ?? BASE_LANGUAGE;
  if (l === BASE_LANGUAGE) {
    return formatInTimeZone(at, timeZone, kind === 'day' ? 'EEEE, d MMMM' : kind === 'short' ? 'd MMM' : kind === 'stamp' ? 'd MMM HH:mm' : 'd MMM yyyy');
  }
  const o: Intl.DateTimeFormatOptions = kind === 'day' ? { weekday: 'long', day: 'numeric', month: 'long' }
    : kind === 'short' ? { day: 'numeric', month: 'short' }
      : kind === 'stamp' ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
        : { day: 'numeric', month: 'short', year: 'numeric' };
  try { return new Intl.DateTimeFormat(intlLocale(l), { ...o, timeZone }).format(at); }
  catch { return noticeDate(BASE_LANGUAGE, at, kind, timeZone); }
}


// ── as HTML ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every name a person typed is escaped — an email client renders HTML (jobs/ownerEmails.ts, A476). */
export const esc = (v: unknown): string => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Words as text in HTML: only what would break the markup (& < >) — an apostrophe in "the POS's" stays as typed. */
export const escText = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A value put into words shown as HTML: text (escaped), a number, or markup the builder made from escaped parts. */
export type HtmlVar = string | number | { html: string };

/**
 * Words as HTML: the words escaped (escText), each value escaped (esc) — a { html } value goes in as it is (a figure in bold). Words hold
 * no markup, so a translation can never break the email; `count` stays a number (it picks the plural form).
 */
export function sayHtml<E extends WordEntries>(say: Say<E>, key: Extract<keyof E, string>, vars?: Readonly<Record<string, HtmlVar>>): string {
  const marks: Record<string, string | number> = {};
  const fills: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(vars ?? {})) {
    if (typeof v === 'number') { marks[k] = v; continue; }
    const token = `\u0001${k}\u0002`;
    marks[k] = token;
    fills.push([token, v !== null && typeof v === 'object' ? v.html : esc(v)]);   // a missing value reads as nothing, as `${…}` did
  }
  let out = escText(say(key, marks));
  for (const [token, fill] of fills) out = out.split(token).join(fill);
  return out;
}

/** An email's sides: left to right, or (Arabic) right to left — where "start" and "end" fall, and the <html> attributes. */
export interface EmailSides { dir: TextDirection; lang: string; start: 'left' | 'right'; end: 'left' | 'right'; attrs: string }
export function emailSides(lang: string | null | undefined): EmailSides {
  const l = languageInfo(lang)?.code ?? BASE_LANGUAGE;
  const dir = dirOf(l);
  // English: no attributes — every English email reads exactly as it did.
  return { dir, lang: l, start: dir === 'rtl' ? 'right' : 'left', end: dir === 'rtl' ? 'left' : 'right', attrs: l === BASE_LANGUAGE ? '' : ` lang="${l}" dir="${dir}"` };
}
