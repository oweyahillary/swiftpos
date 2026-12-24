/**
 * phrase.ts — a sentence the cloud writes for a screen, sent as words to say rather than as words said (multilingual
 * phase 5, part C).
 *
 * The cloud keeps sending its English (`title: 'Stock up for Friday: 140 Tusker lager'` — what an older dashboard, the
 * Excel sheets and the tests read) and, beside it, the same sentence as a phrase:
 *
 *   { k: 'server.screen.recs.stockUpOne.title', v: { day: { k: 'server.screen.common.day_4' }, qty: '140', name: 'Tusker lager' } }
 *
 * A phrase is a key of a word list under words/server/screen/ and its values. A value is plain words (a name, an amount
 * already written "KES 1,200"), a number (`count` picks the plural form), another phrase (a weekday, "3 days", a part
 * of a sentence that is there or not), or a list of values — said "a, b and c" in the screen's language. `low` (a
 * phrase inside another): its first letter lower-cased, as English puts a title mid-sentence.
 *
 * The cloud makes its English FROM the phrase (./say.ts inEnglish), so the two can never say different things; the
 * screen says the phrase in its own language (@zaptill/ui/serverWords), and shows the English as it came when there is
 * no phrase (an older cloud) or a key it does not know (a newer one).
 *
 * Pure types and builders only: the cloud's rules import this without the word lists.
 */
import type { WordEntries, WordSet } from '../../define';

export type PhraseValue = string | number | Phrase | readonly PhraseValue[];

export interface Phrase {
  /** The full key ("server.screen.<list>.<key>"). */
  readonly k: string;
  /** Its values, by placeholder. */
  readonly v?: Readonly<Record<string, PhraseValue>>;
  /** Said inside another sentence: the first letter lower-cased (English "Stock up…" → "…: stock up…"). */
  readonly low?: true;
}

/** A phrase of a list: `say(LIST, 'key', { … })`. The list's `ns` makes the full key. */
export function phraseOf(ns: string, key: string, v?: Readonly<Record<string, PhraseValue>>): Phrase {
  return v ? { k: `${ns}.${key}`, v } : { k: `${ns}.${key}` };
}

/** The same phrase, said inside another sentence (its first letter lower-cased). */
export function lowered(p: Phrase): Phrase {
  return { ...p, low: true };
}

/** Is this a phrase (an object with a key) — and not plain words, a number or a list? */
export function isPhrase(x: unknown): x is Phrase {
  return !!x && typeof x === 'object' && !Array.isArray(x) && typeof (x as Phrase).k === 'string';
}

/** A list's phrase maker, typed by its keys: `const p = phrasesOf(RECS_WORDS); p('promote.title', { name })`. */
export function phrasesOf<E extends WordEntries>(set: WordSet<string, E>) {
  return (key: Extract<keyof E, string>, v?: Readonly<Record<string, PhraseValue>>): Phrase => phraseOf(set.ns, key, v);
}
