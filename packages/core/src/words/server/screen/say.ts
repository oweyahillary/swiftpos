/**
 * say.ts — the cloud's screen text in a language (multilingual phase 5, part C).
 *
 *   inEnglish(phrase)                       the cloud's English, made from the phrase it sends beside it
 *   sayPhrase(phrase, lookup)               the phrase in the lookup's language — null when it holds a key this build
 *                                           does not know (a newer cloud): the screen then shows the English as it came
 *   sayScreenText(english, lookup)          a fixed sentence (a note, a kind's name, a desktop refusal) found by its
 *                                           words in the lists; null when none holds it
 *
 * A phrase's values: plain words as they came, a number (`count` picks the plural form and is written "1,234"), another
 * phrase, or a list —
 * said "a, b and c" with the language's own words (common.listSep, common.listAnd). `low`: the first letter
 * lower-cased (English puts a card's title mid-sentence so; Arabic has no case).
 */
import { createTranslator, type MessageEntry } from '../../../i18n';
import type { RawLookup, WordSet } from '../../define';
import { wordMatcher } from '../errors/say';
import { isPhrase, type Phrase, type PhraseValue } from './phrase';
import { SCREEN_SETS } from './index';
import { SCREEN_LOSS_MSG_WORDS } from './lossMsg';

let index: Map<string, MessageEntry> | null = null;
/** The English of every screen key. */
export function screenEnglish(key: string): MessageEntry | undefined {
  if (!index) {
    index = new Map();
    for (const set of SCREEN_SETS) for (const [k, en] of Object.entries(set.en)) index.set(`${set.ns}.${k}`, en);
  }
  return index.get(key);
}

const SEP = 'server.screen.common.listSep';
const AND = 'server.screen.common.listAnd';
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

class UnknownKey extends Error {}

/**
 * A count as the screen writes it — "1,234", "2.5" — that still picks the plural form: the translator reads a count with
 * Number() (valueOf) and writes it with String() (toString).
 */
class Count {
  constructor(private readonly n: number) {}
  valueOf(): number { return this.n; }
  toString(): string {
    return (Number.isInteger(this.n) ? this.n : Math.round(this.n * 10) / 10).toLocaleString('en-US');
  }
}

function said(p: Phrase, lookup: RawLookup): string {
  const english = screenEnglish(p.k);
  if (english === undefined) throw new UnknownKey(p.k);
  const vars: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(p.v ?? {})) {
    vars[name] = name === 'count' && typeof value === 'number' ? new Count(value) as unknown as number : valueOf(value, lookup);
  }
  const out = lookup(p.k, vars, english);
  return p.low ? lowerFirst(out) : out;
}

function valueOf(value: PhraseValue, lookup: RawLookup): string | number {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (Array.isArray(value)) {
    const items = value.map((x) => String(valueOf(x, lookup)));
    if (items.length <= 1) return items.join('');
    const sep = lookup(SEP, undefined, screenEnglish(SEP));
    return lookup(AND, { rest: items.slice(0, -1).join(sep), last: items[items.length - 1] }, screenEnglish(AND));
  }
  if (isPhrase(value)) return said(value, lookup);
  return String(value);
}

/** The phrase in the lookup's language; null when it holds a key this build does not know. */
export function sayPhrase(p: Phrase | null | undefined, lookup: RawLookup): string | null {
  if (!isPhrase(p)) return null;
  try { return said(p, lookup); } catch (e) { if (e instanceof UnknownKey) return null; throw e; }
}

const english = createTranslator('en', { en: {} });
const englishLookup: RawLookup = (key, vars, en) => english.t(key, vars, en);

/** The cloud's English for a phrase (the words it sends beside it). */
export function inEnglish(p: Phrase): string {
  const out = sayPhrase(p, englishLookup);
  if (out === null) throw new Error(`inEnglish: no screen word ${p.k}`);
  return out;
}

/**
 * The sentences found by their words: every fixed one (no placeholder — only the whole text matches it), and those with
 * values only when they hold enough plain words to be sure (24 letters or more outside the placeholders) — never a
 * fragment ("{n} more", "POS {code}") that would take any text for itself. Never a Watch-list alert's sentence
 * (./lossMsg.ts): it is always stored with its phrase, and found by its words its values ("today", "(others: 0–1)")
 * would stay English inside the translated sentence — the stored English reads better than half of each.
 */
export const TEXT_MIN_WORDS = 24;
const forms = (e: MessageEntry) => (typeof e === 'string' ? [e] : Object.values(e).filter((f): f is string => typeof f === 'string'));
const findable = (e: MessageEntry) => forms(e).every((f) => !/\{\w+\}/.test(f) || f.replace(/\{\w+\}/g, '').length >= TEXT_MIN_WORDS);
/** The lists said only by their phrases — never looked for by their words (a Watch-list message's pieces: "today",
 *  "once", "the branch" would take any text for themselves). */
export const PHRASE_ONLY: ReadonlySet<string> = new Set<string>([SCREEN_LOSS_MSG_WORDS.ns]);
const TEXT_SETS: readonly WordSet[] = SCREEN_SETS.filter((set) => !PHRASE_ONLY.has(set.ns)).map((set) => ({
  ns: set.ns, en: Object.fromEntries(Object.entries(set.en as Record<string, MessageEntry>).filter(([, e]) => findable(e))),
}));
const match = wordMatcher([], TEXT_SETS);
/** A fixed sentence of the screen lists, found by its words, in the lookup's language; null when no list holds it. */
export function sayScreenText(text: string, lookup: RawLookup): string | null {
  const hit = match(text);
  return hit ? lookup(hit.key, hit.vars, hit.english) : null;
}
