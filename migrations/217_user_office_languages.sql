-- Migration 217 — Each person's back-office language, kept by the cloud (multilingual phase 5 part A,
-- docs/multilingual/PHASE5-AGENT-BRIEF.md)
--
-- Owner, 2026-12-24: "only what a client (owner, manager, cashier) reads" — the owner's emails (the daily summary, stock
-- alerts, the monthly pack, the owner alerts, the cloud plan's invoice and receipt, the password reset and sign-in codes,
-- the sign-in pause notice) and the in-app notifications go out in the language the person reads the back office in.
--
-- The screens keep each person's choice on the device (packages/ui/src/i18n.tsx, the 'office' surface); the cloud had no
-- way to know it. When a person taps the back-office language toggle (the web dashboard / owner phone, or the desktop
-- manager screens — never the POS's toggle, which is the POS's choice, not the office's) the screen tells the cloud, and it
-- is stored here, one row per person.
--
-- A table of its own, NOT a column on public.users: every write to users fires the staff sync (migrations 150 / 151 —
-- bump_sync_version and log_sync_change), so a column there would make every POS pull its staff list again on each tap.
--
-- Read by the cloud only (service role): lib/noticeLanguage.ts. A stored language counts only while the business's
-- 'multilingual' switch is on and it is English or the business's CURRENT second language (languages.ts activeLanguage);
-- otherwise — and for a person with no row — the business's default screen language (business_settings
-- default_language). So turning the switch off, or changing the second language, returns everyone to a language the
-- business still uses, with no clean-up here.
--
-- Additive, idempotent, no function. Reversible: DROP TABLE public.user_office_languages;

CREATE TABLE IF NOT EXISTS public.user_office_languages (
  user_id     uuid        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  business_id uuid        NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  language    text        NOT NULL CHECK (language ~ '^[a-z]{2,3}$'),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_office_languages_business_idx ON public.user_office_languages (business_id);

COMMENT ON TABLE public.user_office_languages IS
  '217 (multilingual phase 5): the language each person last chose for the back office (web dashboard, desktop manager screens) — the language of their emails and in-app notifications. Counts only while the multilingual switch is on and it is English or the current second language; else business_settings.default_language.';

-- The anon key ships in every dashboard bundle (migration 29): RLS on, no policy — only the service role reads or writes.
ALTER TABLE public.user_office_languages ENABLE ROW LEVEL SECURITY;

INSERT INTO public.schema_migrations (version, notes)
VALUES ('217_user_office_languages', 'Multilingual phase 5: user_office_languages — each person''s back-office language, for their emails and in-app notifications')
ON CONFLICT (version) DO NOTHING;
