/**
 * serverWords.ts — the screens' side of the text the cloud (and the desktop POS's main process) writes onto them
 * (multilingual phase 5, part C): the Analytics page's cards, summary, tiles, notes and "what sells together", the Watch
 * list's kinds of alert, Close Branch's lines on the desktop, and the desktop's {ok:false, error} refusals.
 *
 *   const say = useServerSay();   say(x.title, x.say?.title)      a component on a translated screen
 *   sayServer(english, phrase)                                     anywhere else (the translated screen showing)
 *   sayText(english, code)                                         a refusal or note that came as words only
 *
 * The cloud sends its English and, beside it, the same sentence as a phrase (@zaptill/core/words/server/screen/phrase):
 * on a translated screen the phrase is said in its language; no phrase (an older cloud), or a key this build does not
 * know (a newer one): the words are looked for in the lists (a fixed note, a kind's name, a desktop refusal — and the
 * refusals' lists, @zaptill/ui/serverErrors); nothing found: the English as it came. An English screen shows the English.
 *
 * The word lists load on their own (not in the start-up chunk — the desktop POS's 460 kB budget): until they have, the
 * English shows, and a component using useServerSay draws again once they are in.
 */
import { useEffect, useMemo, useState } from 'react';
import { BASE_LANGUAGE } from '@zaptill/core/languages';
import type { Phrase } from '@zaptill/core/words/server/screen/phrase';
import { pageSpeech, useI18n } from './i18n';
import { sayError } from './serverErrors';

type Speaker = typeof import('@zaptill/core/words/server/screen/say');
type Lookup = (key: string, vars?: Readonly<Record<string, string | number>>, english?: unknown) => string;

let speak: Speaker | null = null;
let loading: Promise<void> | null = null;
const waiting = new Set<() => void>();

/** Fetch the word lists (their own chunk; bundled with the app, so offline is fine). Safe to call often. */
export function loadScreenWords(): Promise<void> {
  if (!loading) {
    loading = import('@zaptill/core/words/server/screen/say')
      .then((m) => { speak = m; for (const f of waiting) f(); waiting.clear(); })
      .catch(() => { loading = null; /* the chunk did not load: English stays; the next call tries again */ });
  }
  return loading;
}

function said(english: string, phrase: Phrase | null | undefined, lang: string, lookup: Lookup): string {
  if (lang === BASE_LANGUAGE || !english) return english;
  if (!speak) { void loadScreenWords(); return english; }
  try {
    const l = lookup as Parameters<Speaker['sayPhrase']>[1];
    return (phrase ? speak.sayPhrase(phrase, l) : null) ?? speak.sayScreenText(english, l) ?? english;
  } catch { return english; }
}

/** The cloud's sentence in the language of the translated screen showing now; the English as it came otherwise. */
export function sayServer(english: string, phrase?: Phrase | null): string {
  const page = pageSpeech();
  return page ? said(english, phrase, page.lang, page.lookup as Lookup) : english;
}

/**
 * Words that came as words only — a refusal ({ ok:false, error }), a note: the refusals' lists first (sayError), then
 * the screen lists; the English as it came when neither holds them.
 */
export function sayText(english: string | null | undefined, code?: string | null): string {
  const text = String(english ?? '');
  const refusal = sayError(text, code);
  return refusal !== text ? refusal : sayServer(text);
}

/** A component's speaker: its screen's language, drawn again once the word lists are in. */
export function useServerSay(): (english: string, phrase?: Phrase | null) => string {
  const { lang, lookup } = useI18n();
  const [, loaded] = useState(0);
  useEffect(() => {
    if (lang === BASE_LANGUAGE || speak) return;
    const f = () => loaded((n) => n + 1);
    waiting.add(f);
    void loadScreenWords();
    return () => { waiting.delete(f); };
  }, [lang]);
  return useMemo(() => (english: string, phrase?: Phrase | null) => said(english, phrase, lang, lookup as Lookup),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, lookup, speak]);
}
