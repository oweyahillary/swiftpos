/**
 * The refusals a screen says in its own language (multilingual phase 5, part B). The cloud's — one list per area, keyed
 * by the refusal's code — then the desktop's own (./pos.ts) and the screens' error display's (./display.ts), found by
 * their words. Arabic and Kiswahili: messages/server/errors.{ar,sw}.ts. How a screen says one: ./say.ts.
 */
import type { KeysOf } from '../../define';
import { ERR_SALE_WORDS } from './sale';
import { ERR_PAYMENT_WORDS } from './payment';
import { ERR_SHIFT_WORDS } from './shift';
import { ERR_APPROVAL_WORDS } from './approvals';
import { ERR_CREDIT_WORDS } from './credit';
import { ERR_STOCK_WORDS } from './stock';
import { ERR_SIGNIN_WORDS } from './signin';
import { ERR_ACCESS_WORDS } from './access';
import { ERR_POS_WORDS } from './pos';
import { ERR_DISPLAY_WORDS } from './display';

/** The cloud's refusals: each key is its code, or CODE.<variant>. */
export const SERVER_CODE_SETS = [
  ERR_SALE_WORDS, ERR_PAYMENT_WORDS, ERR_SHIFT_WORDS, ERR_APPROVAL_WORDS, ERR_CREDIT_WORDS, ERR_STOCK_WORDS, ERR_SIGNIN_WORDS, ERR_ACCESS_WORDS,
] as const;

/** Words made on a screen or on the desktop POS, found by their words (no code). */
export const SERVER_TEXT_SETS = [ERR_POS_WORDS, ERR_DISPLAY_WORDS] as const;

export const SERVER_ERROR_SETS = [...SERVER_CODE_SETS, ...SERVER_TEXT_SETS] as const;

export type ServerErrorKey = KeysOf<(typeof SERVER_ERROR_SETS)[number]>;
