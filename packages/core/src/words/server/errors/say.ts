/**
 * say.ts — a refusal in the screen's language (multilingual phase 5, part B).
 *
 * The cloud refuses in English with a code: `{ error: 'That order has already been refunded', code: 'ALREADY_REFUNDED' }`.
 * The cloud stays English (its logs, the admin portal, older POS builds read those words); the SCREEN says it:
 *
 *   sayServerError(english, code, lookup)   → the words in the lookup's language, or `english` as it came
 *
 * 1. The code picks the candidates — the list's key CODE, or CODE.<variant> where one code has several sentences
 *    (OWNER_ONLY has a dozen). 2. Each candidate's English is a pattern of the cloud's own words: "{name} is sold out.
 *    Remove it from the order to continue." matches "Coke 500ml is sold out. Remove it …" with name = "Coke 500ml", and the
 *    translation is filled with the same values. 3. No code, or none of its sentences match (the desktop's main process
 *    passes on only the words; the desktop's own offline refusals have no code): every list's sentences are tried.
 *    4. Nothing matches → the English as it came — a technical error (a 500, a database failure, a bad request) is never
 *    in a list, so it stays English, as the scope says (docs/multilingual/PHASE5-AGENT-BRIEF.md).
 *
 * The longest match in plain words wins ("Order is already voided" over "Order is already {status}"). A `{count}` must be
 * a number, so "within {count} minutes" never takes "1 hour 30" as its count.
 */
import type { MessageEntry, MessageVars } from '../../../i18n';
import type { RawLookup, WordSet } from '../../define';
import { SERVER_CODE_SETS, SERVER_TEXT_SETS } from './index';

interface Pattern {
  /** The full key, as the other languages' catalogues write it. */
  full: string;
  /** The code it answers (null: found by its words only). */
  code: string | null;
  english: MessageEntry;
  re: RegExp;
  names: string[];
  /** Plain words in it — the more, the surer the match. */
  weight: number;
}

const PLACEHOLDER = /\{(\w+)\}/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function compile(form: string): { re: RegExp; names: string[]; weight: number } {
  const names: string[] = [];
  let src = '';
  let at = 0;
  let weight = 0;
  for (const m of form.matchAll(PLACEHOLDER)) {
    const literal = form.slice(at, m.index);
    src += escape(literal);
    weight += literal.length;
    src += '([\\s\\S]*?)';
    names.push(m[1]);
    at = (m.index ?? 0) + m[0].length;
  }
  const tail = form.slice(at);
  src += escape(tail);
  weight += tail.length;
  return { re: new RegExp(`^${src}$`), names, weight };
}

/** Every sentence of these lists as a pattern: the code lists' keys answer their code, the text lists' only their words. */
function compileSets(codeSets: readonly WordSet[], textSets: readonly WordSet[]): Pattern[] {
  const out: Pattern[] = [];
  const add = (set: WordSet, byCode: boolean) => {
    for (const [key, english] of Object.entries(set.en)) {
      const code = byCode ? key.split('.')[0] : null;
      const forms = typeof english === 'string' ? [english] : Object.values(english).filter((f): f is string => typeof f === 'string');
      for (const form of forms) out.push({ full: `${set.ns}.${key}`, code, english, ...compile(form) });
    }
  };
  for (const set of codeSets) add(set, true);
  for (const set of textSets) add(set, false);
  return out;
}

export interface ErrorMatch { key: string; english: MessageEntry; vars: MessageVars }

function best(list: Pattern[], text: string): ErrorMatch | null {
  let found: (ErrorMatch & { weight: number }) | null = null;
  for (const p of list) {
    if (found && p.weight <= found.weight) continue;
    const m = p.re.exec(text);
    if (!m) continue;
    const vars: Record<string, string | number> = {};
    let fits = true;
    p.names.forEach((name, i) => {
      const v = m[i + 1] ?? '';
      if (name === 'count') {
        const n = Number(v.replace(/,/g, ''));
        if (!v.trim() || !Number.isFinite(n)) fits = false;
        else vars[name] = n;
      } else vars[name] = v;
    });
    if (fits) found = { key: p.full, english: p.english, vars, weight: p.weight };
  }
  return found ? { key: found.key, english: found.english, vars: found.vars } : null;
}

/** A matcher over word lists (compiled once, on first use): the refusals' (below), and any other screen text's. */
export function wordMatcher(codeSets: readonly WordSet[], textSets: readonly WordSet[]): (text: string, code?: string | null) => ErrorMatch | null {
  let all: Pattern[] | null = null;
  return (text, code) => {
    const words = String(text ?? '').trim();
    if (!words) return null;
    all ??= compileSets(codeSets, textSets);
    if (code) {
      const mine = all.filter((p) => p.code === code);
      const hit = mine.length ? best(mine, words) : null;
      if (hit) return hit;
    }
    return best(all, words);
  };
}

let refusals: ReturnType<typeof wordMatcher> | null = null;
/** Which list sentence these words are (by the code first, then by the words alone), with the values the cloud filled in. */
export function matchServerError(text: string, code?: string | null): ErrorMatch | null {
  refusals ??= wordMatcher(SERVER_CODE_SETS, SERVER_TEXT_SETS);
  return refusals(text, code);
}

/** The refusal in the lookup's language; the English as it came when it is not one a list holds. */
export function sayServerError(text: string, code: string | null | undefined, lookup: RawLookup): string {
  const hit = matchServerError(text, code);
  return hit ? lookup(hit.key, hit.vars, hit.english) : text;
}
