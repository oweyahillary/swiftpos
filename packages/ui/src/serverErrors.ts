/**
 * serverErrors.ts — the screens' side of the cloud's refusals (multilingual phase 5, part B): ONE place on the web
 * dashboard, the web POS / Shop POS and the desktop where a refusal is said in the language of the screen showing.
 *
 *   sayError(english, code)   → the words in the translated screen's language, or `english` as it came
 *
 * The cloud stays English; each app's one error display hands its words here as it makes the Error (dashboard
 * lib/api.ts + lib/posError.ts, the POS's POSAuthContext through posError, the desktop's renderer lib/posApi.ts for every
 * IPC call — the cloud's words passed on by the main process, the branch server's, and the POS's own offline refusals).
 * Which language: the translated screen showing (i18n.tsx pageSpeech) — an English page, or a screen not translated, says
 * the English as it came. What is said: words/server/errors/say.ts (the code, then the words; a technical error is in
 * no list and stays English).
 *
 * The word lists load on their own (not in the start-up chunk — the desktop POS's 460 kB budget): until they have, and
 * if they never do, the English shows. Each app asks for them once at start (loadErrorWords).
 */
import { BASE_LANGUAGE } from '@zaptill/core/languages';
import { pageSpeech } from './i18n';

type Speaker = typeof import('@zaptill/core/words/server/errors/say').sayServerError;

let speak: Speaker | null = null;
let loading: Promise<void> | null = null;

/** Fetch the word lists (their own chunk; bundled with the app, so offline is fine). Safe to call often. */
export function loadErrorWords(): Promise<void> {
  if (!loading) {
    loading = import('@zaptill/core/words/server/errors/say')
      .then((m) => { speak = m.sayServerError; })
      .catch(() => { loading = null; /* the chunk did not load: English stays; the next call tries again */ });
  }
  return loading;
}

/** A refusal in the language of the screen showing now; the English as it came on an English screen or for a technical error. */
export function sayError(english: string, code?: string | null): string {
  const page = pageSpeech();
  if (!page || page.lang === BASE_LANGUAGE || !english) return english;
  if (!speak) { void loadErrorWords(); return english; }
  try { return speak(english, code ?? null, page.lookup); } catch { return english; }
}
