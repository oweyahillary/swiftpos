/**
 * routes/tenant.ts — A378: what a client's sign-in address shows before anyone signs in.
 *
 * GET /api/tenant/:subdomain — public (no auth): the business's name, logo and accent colour, so
 * africanfries.<root>/login can show African Fries' logo. Nothing else — no id, no contact details, no status.
 * Owner, 2026-12-21: and its names in the owner's order (`names`, languages.ts businessNameLines) — the name in its second
 * language beside the English one, or none under a logo that carries them — the same lines every POS shows.
 * 404 for a subdomain no business has (the page then says so instead of showing a sign-in form).
 */
import { safeRouter } from '../middleware/asyncHandler';
import { supabase } from '../lib/supabase';
import { findTenant } from '../lib/tenant';
import { businessPosFeatures } from '../lib/posFeatureFlags';
import { SECOND_LANGUAGE_KEY, BUSINESS_NAME_SECOND_KEY, BUSINESS_NAME_ORDER_KEY, secondLanguageIn, businessNameSecondIn,
  businessNameLines } from '@zaptill/core/languages';

const router = safeRouter();

router.get('/:subdomain', async (req, res) => {
  const found = await findTenant(req.params.subdomain);
  if (found.kind === 'error') { res.status(503).json({ error: 'Could not look up this address — please try again' }); return; }
  if (found.kind !== 'found') { res.status(404).json({ error: 'No ZapTill business uses this address', code: 'UNKNOWN_SUBDOMAIN' }); return; }

  const [{ data: brand }, { data: biz }, { data: nameRows }, features] = await Promise.all([
    supabase.from('business_branding').select('accent_hex, logo_png').eq('business_id', found.tenant.id).maybeSingle(),
    supabase.from('businesses').select('logo_url').eq('id', found.tenant.id).maybeSingle(),
    supabase.from('business_settings').select('key, value').eq('business_id', found.tenant.id)
      .in('key', [SECOND_LANGUAGE_KEY, BUSINESS_NAME_SECOND_KEY, BUSINESS_NAME_ORDER_KEY]),
    businessPosFeatures(found.tenant.id).then((f) => f, () => ({})),   // a failed read: English only
  ]);
  const logo = (biz as any)?.logo_url || (brand as any)?.logo_png || null;
  const stored = new Map(((nameRows ?? []) as Array<{ key: string; value: string }>).map((r) => [r.key, r.value]));
  const second = secondLanguageIn(features as Record<string, unknown>, stored.get(SECOND_LANGUAGE_KEY));
  const names = businessNameLines({
    order: stored.get(BUSINESS_NAME_ORDER_KEY), english: found.tenant.name, second,
    shown: businessNameSecondIn(second, stored.get(BUSINESS_NAME_SECOND_KEY)), hasLogo: !!logo,
  });
  // A few minutes in the browser: the page loads it on every visit; a logo change shows within five minutes.
  // logo: prefer the unified Cloudinary URL (tiny to serve); the legacy base64 logo_png is the fallback until migration.
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    name:   found.tenant.name,
    logo,
    accent: (brand as any)?.accent_hex || null,
    names,
  });
});

export default router;
