-- Migration 216 — Menus get a second-language name; a business's menu second names can be counted and cleared
-- (multilingual round 2, docs/SCOPE-MULTILINGUAL.md §8)
--
-- 1. menus.name_second (R2.4). Owner, 2026-12-20: every menu level reads in the second language — the menus ("Food",
--    "Drinks") as well as the categories, products and choices migration 215 covered. Same rule as 215: typed by the owner
--    or their reviewer, never machine-translated; NULL = the English name; 1–120 characters.
--
-- 2. count_menu_second_names / clear_menu_second_names (R2.2). A business's menu second names are always in ITS CURRENT
--    second language: when the owner changes the second language (Arabic → Kiswahili) while names exist, the cloud asks
--    first and, once the owner confirms, clears them in one statement — so an Arabic name can never show on a POS reading
--    Kiswahili. The cloud (service role) calls these; SECURITY INVOKER (the default), so anon / authenticated callers meet
--    the tables' own RLS. The cleared rows reach every POS through the normal menu sync (migration 151's triggers record
--    the updated row ids).
--
-- Sync: menus already feed the till's 'menu' topic (migration 155), whole rows — no trigger change.
-- Additive, idempotent. Reversible:
--   ALTER TABLE public.menus DROP COLUMN name_second;
--   DROP FUNCTION public.count_menu_second_names(uuid); DROP FUNCTION public.clear_menu_second_names(uuid);

ALTER TABLE public.menus ADD COLUMN IF NOT EXISTS name_second text;
ALTER TABLE public.menus DROP CONSTRAINT IF EXISTS menus_name_second_check;
ALTER TABLE public.menus ADD CONSTRAINT menus_name_second_check
  CHECK (name_second IS NULL OR char_length(name_second) BETWEEN 1 AND 120);
COMMENT ON COLUMN public.menus.name_second IS
  '216 (multilingual round 2): the menu''s name in the business''s second language (business_settings.second_language), typed by the owner or their reviewer; NULL = the English name.';

-- How many menu entries of a business carry a second-language name (menus, categories, products, choice groups/options).
CREATE OR REPLACE FUNCTION public.count_menu_second_names(p_business uuid) RETURNS integer
LANGUAGE sql STABLE
AS $$
  SELECT (
      (SELECT count(*) FROM public.menus      m WHERE m.business_id = p_business AND m.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.categories c WHERE c.business_id = p_business AND c.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.products   p WHERE p.business_id = p_business AND p.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.variant_groups vg JOIN public.products p ON p.id = vg.product_id
        WHERE p.business_id = p_business AND vg.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.variant_options vo JOIN public.variant_groups vg ON vg.id = vo.variant_group_id
        JOIN public.products p ON p.id = vg.product_id WHERE p.business_id = p_business AND vo.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.modifier_groups mg JOIN public.products p ON p.id = mg.product_id
        WHERE p.business_id = p_business AND mg.name_second IS NOT NULL)
    + (SELECT count(*) FROM public.modifier_options mo JOIN public.modifier_groups mg ON mg.id = mo.modifier_group_id
        JOIN public.products p ON p.id = mg.product_id WHERE p.business_id = p_business AND mo.name_second IS NOT NULL)
  )::integer;
$$;

-- Clears every menu second name of a business (the owner confirmed a change of second language). Returns how many.
CREATE OR REPLACE FUNCTION public.clear_menu_second_names(p_business uuid) RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE n integer := 0; k integer;
BEGIN
  UPDATE public.menus SET name_second = NULL WHERE business_id = p_business AND name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.categories SET name_second = NULL WHERE business_id = p_business AND name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.products SET name_second = NULL WHERE business_id = p_business AND name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.variant_groups vg SET name_second = NULL FROM public.products p
    WHERE p.id = vg.product_id AND p.business_id = p_business AND vg.name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.variant_options vo SET name_second = NULL FROM public.variant_groups vg, public.products p
    WHERE vg.id = vo.variant_group_id AND p.id = vg.product_id AND p.business_id = p_business AND vo.name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.modifier_groups mg SET name_second = NULL FROM public.products p
    WHERE p.id = mg.product_id AND p.business_id = p_business AND mg.name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  UPDATE public.modifier_options mo SET name_second = NULL FROM public.modifier_groups mg, public.products p
    WHERE mg.id = mo.modifier_group_id AND p.id = mg.product_id AND p.business_id = p_business AND mo.name_second IS NOT NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  RETURN n;
END;
$$;

INSERT INTO public.schema_migrations (version, notes)
VALUES ('216_menu_names_language', 'Multilingual round 2: menus.name_second; count_menu_second_names / clear_menu_second_names (a change of second language clears the old names after the owner confirms)')
ON CONFLICT (version) DO NOTHING;
