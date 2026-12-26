/**
 * server/screen — text the cloud (and the desktop POS's main process) writes onto a client's screens, said in the
 * screen's language (multilingual phase 5, part C, docs/multilingual/PHASE5-AGENT-BRIEF.md): the Analytics page's cards,
 * summary, tiles, notes, branches and "what sells together" (./recs.ts, ./analytics.ts, ./together.ts), the Watch list's
 * kinds of alert (./loss.ts) and each alert's own sentence (./lossMsg.ts), and Close Branch on the desktop (./desktop.ts). Arabic and Kiswahili in
 * messages/server/screen.{ar,sw}.ts, typed by ScreenKey, so the compiler refuses a missing or unknown word.
 *
 * How a sentence travels: ./phrase.ts (a key and its values, beside the English); how it is said: ./say.ts.
 * tests/i18n-server-screen.test.mjs checks registration, plurals, placeholders and the wiring.
 */
import type { KeysOf, WordSet } from '../../define';
import { SCREEN_COMMON_WORDS } from './common';
import { SCREEN_RECS_WORDS } from './recs';
import { SCREEN_ANALYTICS_WORDS } from './analytics';
import { SCREEN_TOGETHER_WORDS } from './together';
import { SCREEN_LOSS_WORDS } from './loss';
import { SCREEN_DESKTOP_WORDS } from './desktop';
import { SCREEN_LOSS_MSG_WORDS } from './lossMsg';

export const SCREEN_SETS = [
  SCREEN_COMMON_WORDS, SCREEN_RECS_WORDS, SCREEN_ANALYTICS_WORDS, SCREEN_TOGETHER_WORDS, SCREEN_LOSS_WORDS, SCREEN_DESKTOP_WORDS, SCREEN_LOSS_MSG_WORDS,
] as const satisfies readonly WordSet[];

/** Every screen word, as the other languages' catalogues write it. */
export type ScreenKey = KeysOf<(typeof SCREEN_SETS)[number]>;
