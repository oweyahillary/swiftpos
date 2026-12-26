/**
 * server/notices — what the cloud writes TO a client, in the recipient's language (multilingual phase 5 part A,
 * docs/multilingual/PHASE5-AGENT-BRIEF.md): the owner's emails and the in-app notifications. One file per family beside
 * this index; Arabic and Kiswahili in messages/server/notices.{ar,sw}.ts, typed by NoticeKey, so the compiler refuses a
 * missing or unknown word. tests/i18n-server-a.test.mjs checks registration, plurals, placeholders and the wiring.
 *
 * ZapTill's own alerts to ZapTill staff (lib/alertNotify.ts, the admin portal, adminNoticeText), logs and technical
 * errors are NOT here: they stay English.
 */
import type { KeysOf, WordSet } from '../../define';
import { NOTICE_EMAIL_WORDS } from './email';
import { NOTICE_ALERT_WORDS } from './alerts';
import { NOTICE_DAILY_WORDS } from './daily';
import { NOTICE_STOCK_WORDS } from './stock';
import { NOTICE_PACK_WORDS } from './pack';
import { NOTICE_CLOUD_PLAN_WORDS } from './cloudPlan';
import { NOTICE_ACCOUNT_WORDS } from './account';
import { NOTICE_IN_APP_WORDS } from './inApp';
import { NOTICE_ACCESS_WORDS } from './access';

export const NOTICE_SETS = [
  NOTICE_EMAIL_WORDS, NOTICE_ALERT_WORDS, NOTICE_DAILY_WORDS, NOTICE_STOCK_WORDS, NOTICE_PACK_WORDS, NOTICE_CLOUD_PLAN_WORDS,
  NOTICE_ACCOUNT_WORDS, NOTICE_IN_APP_WORDS, NOTICE_ACCESS_WORDS,
] as const satisfies readonly WordSet[];

/** Every notice word, as the other languages' catalogues write it. */
export type NoticeKey = KeysOf<(typeof NOTICE_SETS)[number]>;
