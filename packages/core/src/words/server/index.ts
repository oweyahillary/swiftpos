/**
 * Every word list for text the cloud writes for a client (multilingual phase 5, docs/multilingual/PHASE5-AGENT-BRIEF.md):
 * the refusals a screen says by their code (errors/, part B) and the emails and in-app notifications written for the
 * client (notices/, part A). Kept apart from the POS's lists (words/index.ts) and the back office's (words/office/index.ts)
 * so each suite checks its own.
 *
 * Each part registers its own sets with ONE line in each list below (append only your own line).
 */
import type { WordSet } from '../define';
import { SERVER_ERROR_SETS, type ServerErrorKey } from './errors/index';
import { NOTICE_SETS, type NoticeKey } from './notices/index';   // part A
import { SCREEN_SETS, type ScreenKey } from './screen/index';   // part C

/** Every server word list, by part — the tests read every one. */
export const SERVER_AREAS: Readonly<Record<string, readonly WordSet[]>> = {
  errors: SERVER_ERROR_SETS,
  notices: NOTICE_SETS,   // part A
  screen: SCREEN_SETS,   // part C
};

export const SERVER_WORD_SETS: readonly WordSet[] = Object.values(SERVER_AREAS).flat();

/** Every server key, as the other languages' catalogues write them. */
export type ServerKey =
  | ServerErrorKey
  | NoticeKey   // part A
  | ScreenKey;   // part C
