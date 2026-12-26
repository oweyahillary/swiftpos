/**
 * define.ts — a screen's word list (docs/SCOPE-MULTILINGUAL.md §5.1, phase 2b).
 *
 * A screen's English lives in a small list beside it, not in the English catalogue:
 *
 *   export const PAY_WORDS = defineWords('pos.pay', { title: 'Payment', items: { one: '{count} item', other: '{count} items' } });
 *   const w = useWords(PAY_WORDS);   w('title')   w('items', { count: 3 })        (@zaptill/ui/i18n)
 *
 * Why beside the screen: the English catalogue ships in the POS's start-up chunk (the 460 kB budget,
 * apps/desktop/test/lazy-load-a517.test.mjs). A list is imported only by the screens that use it, so its English sits in
 * the same chunk as the screen — where the English already was — and a key is written once, short. The other languages
 * hold every list's words under the full key ("pos.pay.title") in messages/{ar,sw}.ts, which load only when shown.
 *
 * Every list is registered in words/index.ts: the compiler then refuses a language missing one of its words (the
 * Catalogue type), and tests/i18n-screens.test.mjs checks placeholders and plurals like the catalogue's own.
 */
import { createTranslator, type MessageEntry, type MessageVars } from '../i18n';

export type WordEntries = Readonly<Record<string, MessageEntry>>;

export interface WordSet<NS extends string = string, E extends WordEntries = WordEntries> {
  /** The list's name: its keys read "<ns>.<key>" in the other languages' catalogues. */
  readonly ns: NS;
  /** The English. */
  readonly en: E;
}

/** Pure (no side effects): a bundler drops a list nothing reads — the POS's start-up chunk carries only the words it uses. */
/*@__NO_SIDE_EFFECTS__*/
export function defineWords<const NS extends string, const E extends WordEntries>(ns: NS, en: E): WordSet<NS, E> {
  return { ns, en };
}

/** A list's full keys, as the other languages write them. */
export type KeysOf<S> = S extends WordSet<infer NS, infer E> ? `${NS}.${Extract<keyof E, string>}` : never;

/** A list's words in one language: `say(key, vars)`. */
export type Say<E extends WordEntries> = (key: Extract<keyof E, string>, vars?: MessageVars) => string;

/** The lookup a translator offers (Translator.t). */
export type RawLookup = (key: string, vars?: MessageVars, english?: MessageEntry) => string;

/** One of a list's keys. */
export type WordOf<S> = S extends WordSet<string, infer E> ? Extract<keyof E, string> : never;

/**
 * Words that crossed a boundary as a plain string (another process, the cloud): a key of the list → its words; anything
 * else (an older process's English, a server's message) → shown as it came. Never a key on screen.
 */
export function sayEither<E extends WordEntries>(set: WordSet<string, E>, say: Say<E>, keyOrText: string): string {
  return Object.prototype.hasOwnProperty.call(set.en, keyOrText) ? say(keyOrText as Extract<keyof E, string>) : keyOrText;
}

const englishOnly = createTranslator('en', { en: {} });

/** A list's words in English — the default for a core helper that formats words (a test, the main process's logs). */
/*@__NO_SIDE_EFFECTS__*/
export function inEnglish<E extends WordEntries>(set: WordSet<string, E>): Say<E> {
  return (key, vars) => englishOnly.t(`${set.ns}.${key}`, vars, set.en[key]);
}

/** A list's words through a translator — for code that is not a component (useWords is the screen's way). */
export function sayWith<E extends WordEntries>(set: WordSet<string, E>, lookup: RawLookup): Say<E> {
  return (key, vars) => lookup(`${set.ns}.${key}`, vars, set.en[key]);
}
