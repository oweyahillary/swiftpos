/**
 * The business's second language — set by ZapTill in the admin portal (owner, 2026-12-21: "if i enable two languages for
 * the client they will tell me which two languages they want i will configure them on the admin portal not owners
 * portal"). The owner's dashboard shows it, and keeps every other language choice (the screens' start language, each
 * printout's language, the name in the second language and the order the names show in).
 *
 * Multilingual round 2 (R2.2, docs/SCOPE-MULTILINGUAL.md §8): the menu's second names are always in the CURRENT second
 * language. A change to another language while names exist is refused (409 MENU_NAMES_OTHER_LANGUAGE, with the count and
 * the names' language) until it is sent again with clearMenuNames — then the names are removed and the language saved.
 * "None" keeps them for later.
 */
import {
  SECOND_LANGUAGE_KEY, MENU_NAMES_LANGUAGE_KEY, MULTILINGUAL_FEATURE,
  secondLanguageSettingValue, secondLanguageOf, secondLanguageChangeNeedsClear,
} from '@zaptill/core/languages';
import { countMenuSecondNames, clearMenuSecondNames } from './menuSecondNames';
import { businessPosFeatures } from './posFeatureFlags';
import { supabase } from './supabase';

export type SecondLanguageRefusal = { ok: false; status: 400 | 403 | 409 | 500; body: Record<string, unknown> };
export type SecondLanguageSaved = { ok: true; value: string; cleared: number };

async function putSetting(businessId: string, key: string, value: string): Promise<void> {
  const { data: existing, error: readErr } = await supabase
    .from('business_settings').select('id').eq('business_id', businessId).eq('key', key).maybeSingle();
  if (readErr) throw readErr;
  const { error } = existing
    ? await supabase.from('business_settings').update({ value, updated_at: new Date().toISOString() }).eq('id', existing.id)
    : await supabase.from('business_settings').insert({ business_id: businessId, key, value });
  if (error) throw error;
}

/** What the admin portal shows: the switch, the language and how many menu names are in which language. */
export async function readSecondLanguage(businessId: string): Promise<{
  enabled: boolean; second: string | null; menuNamesLanguage: string | null; menuNames: number | null;
}> {
  const enabled = (await businessPosFeatures(businessId))[MULTILINGUAL_FEATURE as 'multilingual'] === true;
  const { data, error } = await supabase.from('business_settings').select('key, value')
    .eq('business_id', businessId).in('key', [SECOND_LANGUAGE_KEY, MENU_NAMES_LANGUAGE_KEY]);
  if (error) throw error;
  const stored = new Map(((data ?? []) as Array<{ key: string; value: string }>).map((r) => [r.key, r.value]));
  const second = secondLanguageOf(stored.get(SECOND_LANGUAGE_KEY));
  let menuNames: number | null = null;
  try { menuNames = await countMenuSecondNames(businessId); } catch { /* migration 216 not run yet: unknown */ }
  return { enabled, second, menuNamesLanguage: secondLanguageOf(stored.get(MENU_NAMES_LANGUAGE_KEY)) ?? second, menuNames };
}

/** Sets the second language ('' = none). Only while the business's Languages switch is on; only a language ZapTill has. */
export async function setSecondLanguage(businessId: string, raw: unknown, clearMenuNames: boolean):
    Promise<SecondLanguageSaved | SecondLanguageRefusal> {
  if ((await businessPosFeatures(businessId))[MULTILINGUAL_FEATURE as 'multilingual'] !== true) {
    return { ok: false, status: 403, body: { error: 'Switch Languages on for this client first.', code: 'ADMIN_ONLY_FEATURE' } };
  }
  const clean = secondLanguageSettingValue(raw);
  if (clean === null) return { ok: false, status: 400, body: { error: 'Choose a language from the list.', code: 'INVALID_VALUE' } };

  let cleared = 0;
  if (clean !== '') {
    const { data: rows, error } = await supabase.from('business_settings').select('key, value')
      .eq('business_id', businessId).in('key', [MENU_NAMES_LANGUAGE_KEY, SECOND_LANGUAGE_KEY]);
    if (error) throw error;
    const stored = new Map(((rows ?? []) as Array<{ key: string; value: string }>).map((r) => [r.key, r.value]));
    const namesLanguage = secondLanguageOf(stored.get(MENU_NAMES_LANGUAGE_KEY)) ?? secondLanguageOf(stored.get(SECOND_LANGUAGE_KEY));
    let count: number;
    try { count = await countMenuSecondNames(businessId); }
    catch {
      return { ok: false, status: 500, body: { error: 'Could not check the menu names in the second language (database migration 216).', code: 'MIGRATION_PENDING' } };
    }
    if (secondLanguageChangeNeedsClear(clean, namesLanguage, count)) {
      if (!clearMenuNames) {
        return { ok: false, status: 409, body: {
          error: `The menu has ${count} name${count === 1 ? '' : 's'} in another language. Remove them to change the language.`,
          code: 'MENU_NAMES_OTHER_LANGUAGE', count, language: namesLanguage,
        } };
      }
      cleared = await clearMenuSecondNames(businessId);
    }
  }
  await putSetting(businessId, SECOND_LANGUAGE_KEY, clean);
  if (clean !== '') await putSetting(businessId, MENU_NAMES_LANGUAGE_KEY, clean);
  return { ok: true, value: clean, cleared };
}
