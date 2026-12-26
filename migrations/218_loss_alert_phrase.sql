-- Migration 218 — Each Watch-list alert's sentence kept as words to say, beside its English (multilingual phase 5
-- follow-up, docs/multilingual/PHASE5-AGENT-BRIEF.md)
--
-- The cloud's hourly job (apps/server/src/jobs/lossAlerts.ts, rules in lib/lossAlertRules.ts) writes each alert's own
-- sentence into public.loss_alerts.message, in English ("Mary voided 6 paid orders today (others: 0–1). Worth a look.").
-- The Watch list, the bell and the daily email showed it in English to an owner or manager reading Arabic or Kiswahili.
--
-- message_phrase: the same sentence as a phrase — a key of the word list
-- packages/core/src/words/server/screen/lossMsg.ts and its values (names as typed, amounts as written, when, against
-- whom), e.g. {"k":"server.screen.lossMsg.paidVoids.food","v":{"who":"Mary","count":6,"when":{"k":"server.screen.lossMsg.whenToday"},…}}.
-- The English in message is MADE from it, so the two never differ. The screens say the phrase in the reader's language
-- and fall back to message (a row written before this migration, or a key the screen's build does not know).
--
-- message stays exactly as it is (an older dashboard, the tests and the reports read it). No column on another table:
-- the bell's copies (public.notifications) are written once in each reader's own language.
--
-- Until this runs the job stores the English alone, as before (it notices the missing column and writes without it).
--
-- Additive, idempotent, no function, no index. Reversible: ALTER TABLE public.loss_alerts DROP COLUMN message_phrase;

ALTER TABLE public.loss_alerts ADD COLUMN IF NOT EXISTS message_phrase jsonb NULL;

COMMENT ON COLUMN public.loss_alerts.message_phrase IS
  'The alert''s sentence as words to say (key + values, words/server/screen/lossMsg.ts); message is its English. Migration 218.';
