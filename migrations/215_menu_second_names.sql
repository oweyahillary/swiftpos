-- Migration 215 — Menu names in the business's second language (multilingual phase 3, docs/SCOPE-MULTILINGUAL.md §5.4)
--
-- Owner, 2026-12-20 ("Can we translate menu items also on the receipt also"): a business with a second language (Arabic,
-- Kiswahili …, business_settings.second_language) can give each menu entry a name in that language. The owner — or the
-- reviewer they appoint — types it; ZapTill never machine-translates a menu. Empty (NULL) = the English name is used, so a
-- menu that is only half translated still reads everywhere.
--
--   products          a product, a set meal / combo (a product with is_combo), a fuel grade — every business type
--   categories        the POS's category tabs
--   variant_groups    "Size", "Spice level"            variant_options   "Large", "Spicy"
--   modifier_groups   "Extras"                         modifier_options  "Extra cheese"
--
-- The column is `name_second` on each (packages/core/src/itemNames.ts reads it: itemName / secondNameOf). The orders keep
-- English names only; a printout or a screen in the second language reads the menu's name_second when it shows it.
-- The cloud stores it only while the admin portal's 'multilingual' switch is on (routes refuse it otherwise) and cleans it
-- (trimmed, at most 120 characters — the CHECK below is the backstop).
--
-- Sync: these tables already feed the till's 'menu' topic (migration 151's triggers record row ids, not columns), so a
-- typed name reaches every POS with the next menu sync. No trigger changes.
--
-- Additive, idempotent; nothing existing changes meaning (NULL = today's behaviour). Reversible:
--   ALTER TABLE public.<table> DROP COLUMN name_second;   -- for each of the six tables

-- Plain statements, one table at a time (scripts/build-schema-index.mjs and schema-parity.mjs read them).
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_name_second_check;
ALTER TABLE public.products ADD CONSTRAINT products_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.products.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_name_second_check;
ALTER TABLE public.categories ADD CONSTRAINT categories_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.categories.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

ALTER TABLE public.variant_groups ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.variant_groups DROP CONSTRAINT IF EXISTS variant_groups_name_second_check;
ALTER TABLE public.variant_groups ADD CONSTRAINT variant_groups_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.variant_groups.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

ALTER TABLE public.variant_options ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.variant_options DROP CONSTRAINT IF EXISTS variant_options_name_second_check;
ALTER TABLE public.variant_options ADD CONSTRAINT variant_options_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.variant_options.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

ALTER TABLE public.modifier_groups ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.modifier_groups DROP CONSTRAINT IF EXISTS modifier_groups_name_second_check;
ALTER TABLE public.modifier_groups ADD CONSTRAINT modifier_groups_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.modifier_groups.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

ALTER TABLE public.modifier_options ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.modifier_options DROP CONSTRAINT IF EXISTS modifier_options_name_second_check;
ALTER TABLE public.modifier_options ADD CONSTRAINT modifier_options_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.modifier_options.name_second IS
  '215 (multilingual phase 3): the name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

INSERT INTO public.schema_migrations (version, notes)
VALUES ('215_menu_second_names', 'Multilingual phase 3: name_second (nullable, 1-120 chars) on products, categories, variant_groups, variant_options, modifier_groups, modifier_options - the menu name in the business''s second language; NULL = English')
ON CONFLICT (version) DO NOTHING;
