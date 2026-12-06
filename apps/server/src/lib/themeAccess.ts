/**
 * themeAccess.ts — theme-rules re-export + the brand-colour column fallback (A597).
 *
 * Themes are a PER-BRANCH entitlement now (branch_cloud_plans.premium 'themes', A624): pos.ts reads
 * featureBranches(…, 'themes') and business.ts's businessHasThemes via anyBranchHasFeature. The old per-business master
 * switch (feature_flags key 'themes', A323) is retired — migration 206 dropped its rows, as migration 205 did for the
 * analytics switch. THEMES_FLAG still names the key (re-exported for the tests and the catalogue-version read). The theme
 * rules themselves are the pure functions in themeRules.ts; this module only adds the brand-colour column fallback used
 * while migration 179 rolls out.
 */
import { supabase } from './supabase';
export { THEMES_FLAG, effectiveThemeId, themeWriteError, brandColourWriteError, effectiveBrandColours, BRAND_COLOUR_FIELDS } from './themeRules';

/** A597: migration 179's columns. A read that names them on a database not yet migrated is retried without them, so the
 *  Branding page, the dashboard and every POS's pull keep working whatever order the deploy and the migration land in. */
const BRAND_COLOUR_COLUMN = /primary_hex|secondary_hex/;
export function withoutBrandColourColumns(columns: string): string {
  return columns.split(',').map((c) => c.trim()).filter((c) => !BRAND_COLOUR_COLUMN.test(c)).join(', ');
}
export function isMissingBrandColourColumn(error: { message?: string; code?: string } | null | undefined): boolean {
  return !!error && BRAND_COLOUR_COLUMN.test(String(error.message ?? '')) && (error.code === '42703' || /does not exist|column/i.test(String(error.message ?? '')));
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function selectBusinessBranding(businessId: string, columns: string): Promise<{ data: any; error: any }> {
  const read = (cols: string) => supabase.from('business_branding').select(cols).eq('business_id', businessId).maybeSingle();
  const r = await read(columns);
  if (isMissingBrandColourColumn(r.error)) return read(withoutBrandColourColumns(columns));
  return r;
}
