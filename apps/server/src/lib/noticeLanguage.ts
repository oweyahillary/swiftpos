/**
 * noticeLanguage.ts — the language a client's email or in-app notification is written in (multilingual phase 5 part A,
 * docs/multilingual/PHASE5-AGENT-BRIEF.md; migration 217).
 *
 * Owner, 2026-12-24: only what a CLIENT reads (the owner, a manager, a cashier) — the owner's emails and the bell's
 * notifications. ZapTill's own alerts to ZapTill staff (lib/alertNotify.ts), logs and technical errors stay English.
 *
 * Whose language: the recipient's BACK-OFFICE choice — the one they tap on the web dashboard or the desktop manager screens
 * (the screens tell the cloud: PUT /api/me/office-language, kept in public.user_office_languages). Never the POS's toggle.
 * It counts only while the business's 'multilingual' switch is on and it is English or the business's CURRENT second
 * language (languages.ts activeLanguage); with no (usable) choice — someone who never tapped, an address the scheduler
 * holds that is nobody's account — the business's default screen language. Languages off: English, as always.
 *
 * Reads only when there is something to send, and only what the answer needs: one read of the switches; the settings
 * only while the switch is on; the people's choices only while a second language is in force. Any read failing (an older
 * database, before migration 217): English — a notice is never lost to its language.
 *
 * The words: each family's list (@zaptill/core/words/server/notices/*) said in a language by wordsIn(list, lang) —
 * lib/noticeWords.ts (pure: the email builders import it without the database).
 */
export { wordsIn, noticeDir, noticeDate, phraseIn } from './noticeWords';
import {
  activeLanguage, secondLanguageIn, defaultLanguageOf, BASE_LANGUAGE, SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY,
  MULTILINGUAL_FEATURE, type DefaultLanguageMode,
} from '@zaptill/core/languages';
import { supabase } from './supabase';
import { businessPosFeatures } from './posFeatureFlags';
import { resolveOwnerUserId } from './ownerBusiness';
import { sendEmail, type MailOptions } from './mailer';

/** Migration 217's table: one row per person, their last back-office language. */
export const OFFICE_LANGUAGES_TABLE = 'user_office_languages';

// ── whose language ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The business's languages in force: the second (null = English only) and the default screen language. */
export interface BusinessLanguages { second: string | null; businessDefault: DefaultLanguageMode }
const ENGLISH: BusinessLanguages = { second: null, businessDefault: 'en' };

export async function businessLanguages(businessId: string | null | undefined): Promise<BusinessLanguages> {
  if (!businessId) return ENGLISH;
  try {
    const features = await businessPosFeatures(businessId);
    if ((features as Record<string, unknown>)[MULTILINGUAL_FEATURE] !== true) return ENGLISH;   // the switch is off: no further read
    const { data, error } = await supabase.from('business_settings').select('key, value')
      .eq('business_id', businessId).in('key', [SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY]);
    if (error) return ENGLISH;
    const map = new Map(((data ?? []) as Array<{ key: string; value: unknown }>).map((r) => [r.key, r.value]));
    const second = secondLanguageIn(features as Record<string, unknown>, map.get(SECOND_LANGUAGE_KEY));
    return second ? { second, businessDefault: defaultLanguageOf(map.get(DEFAULT_LANGUAGE_KEY)) } : ENGLISH;
  } catch { return ENGLISH; }
}

/** The business's own language: what a notice for nobody in particular (a branch-wide one) and an unknown address read. */
export function businessLanguage(langs: BusinessLanguages): string {
  return activeLanguage(null, langs.second, langs.businessDefault);
}

/** Each person's stored back-office choice (raw), by users.id. Empty when none, or before migration 217. */
async function storedChoices(businessId: string, userIds: readonly string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    for (let i = 0; i < ids.length; i += 150) {
      const { data, error } = await supabase.from('user_office_languages').select('user_id, language')
        .eq('business_id', businessId).in('user_id', ids.slice(i, i + 150));
      if (error) return out;
      for (const r of (data ?? []) as Array<{ user_id: string; language: string }>) out.set(r.user_id, r.language);
    }
  } catch { /* English below */ }
  return out;
}

/** The language for each of these people (users.id); a null id (nobody in particular) is the business's language. */
export async function languagesOfUsers(businessId: string, userIds: ReadonlyArray<string | null>, known?: BusinessLanguages): Promise<Map<string | null, string>> {
  const langs = known ?? await businessLanguages(businessId);
  const out = new Map<string | null, string>();
  const ids = userIds.filter((x): x is string => !!x);
  const stored = langs.second ? await storedChoices(businessId, ids) : new Map<string, string>();
  for (const id of userIds) out.set(id, activeLanguage(id ? stored.get(id) : null, langs.second, langs.businessDefault));
  return out;
}

export async function languageOfUser(businessId: string, userId: string | null, known?: BusinessLanguages): Promise<string> {
  return (await languagesOfUsers(businessId, [userId], known)).get(userId) ?? BASE_LANGUAGE;
}

/**
 * The language for each email address of a business: the person whose address it is (a users row of the business; the
 * owner by their sign-in address too), else the business's language — an address the owner typed into the scheduler is
 * nobody's account, and reads what the business reads.
 */
export async function languagesOfEmails(businessId: string, emails: readonly string[], known?: BusinessLanguages): Promise<Map<string, string>> {
  const langs = known ?? await businessLanguages(businessId);
  const norm = (e: unknown) => String(e ?? '').trim().toLowerCase();
  const out = new Map<string, string>();
  const fallback = businessLanguage(langs);
  for (const e of emails) out.set(norm(e), fallback);
  if (!langs.second || !emails.length) return out;
  try {
    const { data, error } = await supabase.from('users').select('id, email').eq('business_id', businessId).limit(2000);
    if (error) return out;
    const byEmail = new Map<string, string>();
    for (const u of (data ?? []) as Array<{ id: string; email: string | null }>) if (u.email) byEmail.set(norm(u.email), u.id);
    // The owner's sign-in address (auth) is often not on their users row: the owner's row answers for it.
    const unmatched = [...out.keys()].filter((e) => !byEmail.has(e));
    if (unmatched.length) {
      const ownerUid = await resolveOwnerUserId(businessId).catch(() => null);
      if (ownerUid) {
        const { data: biz } = await supabase.from('businesses').select('owner_id, email').eq('id', businessId).maybeSingle();
        const ownerEmails = new Set<string>([norm((biz as { email?: string | null } | null)?.email)]);
        const authId = (biz as { owner_id?: string | null } | null)?.owner_id;
        if (authId) {
          try { const { data: a } = await supabase.auth.admin.getUserById(authId); ownerEmails.add(norm(a?.user?.email)); } catch { /* the business email only */ }
        }
        for (const e of unmatched) if (e && ownerEmails.has(e)) byEmail.set(e, ownerUid);
      }
    }
    const people = await languagesOfUsers(businessId, [...new Set(byEmail.values())], langs);
    for (const e of out.keys()) { const id = byEmail.get(e); if (id) out.set(e, people.get(id) ?? fallback); }
  } catch { /* the business's language for all */ }
  return out;
}

/** The owner's language (their users row), else the business's. */
export async function ownerLanguage(businessId: string, known?: BusinessLanguages): Promise<{ userId: string | null; lang: string }> {
  const langs = known ?? await businessLanguages(businessId);
  const userId = await resolveOwnerUserId(businessId).catch(() => null);
  return { userId, lang: langs.second ? await languageOfUser(businessId, userId, langs) : BASE_LANGUAGE };
}

/** Just the owner's language — no read of who the owner is while the business has no second language. */
export async function ownerLanguageOf(businessId: string): Promise<string> {
  try {
    const langs = await businessLanguages(businessId);
    return langs.second ? (await ownerLanguage(businessId, langs)).lang : BASE_LANGUAGE;
  } catch { return BASE_LANGUAGE; }
}

/**
 * The language of an email sent before anyone is signed in (a password reset, a sign-in code, the sign-in pause notice):
 * the account's own business — the first users row with this address — and that person's choice; else English.
 */
export async function languageOfEmailAnywhere(email: string): Promise<string> {
  const e = String(email ?? '').trim().toLowerCase();
  if (!e.includes('@')) return BASE_LANGUAGE;
  try {
    const { data } = await supabase.from('users').select('id, business_id').ilike('email', e).limit(5);
    const row = ((data ?? []) as Array<{ id: string; business_id: string | null }>).find((r) => r.business_id);
    if (row?.business_id) return languageOfUser(row.business_id, row.id);
    const { data: biz } = await supabase.from('businesses').select('id').ilike('email', e).limit(1);
    const id = ((biz ?? []) as Array<{ id: string }>)[0]?.id;
    return id ? businessLanguage(await businessLanguages(id)) : BASE_LANGUAGE;
  } catch { return BASE_LANGUAGE; }
}

/** The recipients grouped by language, in the order they came (English only: one group, as one email went before). */
export async function byLanguage(businessId: string, to: readonly string[], known?: BusinessLanguages): Promise<Array<{ lang: string; to: string[] }>> {
  const list = [...new Set(to.map((e) => String(e ?? '').trim()).filter(Boolean))];
  if (!list.length) return [];
  const langs = await languagesOfEmails(businessId, list, known);
  const groups = new Map<string, string[]>();
  for (const e of list) {
    const l = langs.get(e.toLowerCase()) ?? BASE_LANGUAGE;
    groups.set(l, [...(groups.get(l) ?? []), e]);
  }
  return [...groups].map(([lang, addrs]) => ({ lang, to: addrs }));
}

/**
 * One email to many people, each in their own language: one send per language, built for it. Every group is tried; the
 * first failure is thrown after (the callers' "not sent: try again next run" — as the single send before).
 */
export async function sendInLanguages(businessId: string, to: readonly string[], build: (lang: string) => Omit<MailOptions, 'to'>,
  known?: BusinessLanguages): Promise<number> {
  const groups = await byLanguage(businessId, to, known);
  let failure: unknown = null;
  for (const g of groups) {
    try { await sendEmail({ ...build(g.lang), to: g.to.join(', ') }); } catch (e) { failure ??= e; }
  }
  if (failure) throw failure;
  return groups.length;
}

// ── a person's choice (PUT /api/me/office-language) ─────────────────────────────────────────────────────────────────

export type SaveOfficeLanguage = { ok: true; language: string; stored: boolean } | { ok: false; status: 400 | 503; error: string; code: string };

/**
 * Keeps the language a person chose for the back office. Only English or the business's second language in force — any
 * other value is refused; with languages off nothing is stored (there is nothing to choose) and English is the answer.
 */
export async function saveOfficeLanguage(businessId: string, userId: string, raw: unknown): Promise<SaveOfficeLanguage> {
  const wanted = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const langs = await businessLanguages(businessId);
  if (!langs.second) {
    return wanted === BASE_LANGUAGE || wanted === '' ? { ok: true, language: BASE_LANGUAGE, stored: false }
      : { ok: false, status: 400, error: 'This business has no second language.', code: 'NO_SECOND_LANGUAGE' };
  }
  if (wanted !== BASE_LANGUAGE && wanted !== langs.second) {
    return { ok: false, status: 400, error: 'Choose English or the business\'s second language.', code: 'INVALID_LANGUAGE' };
  }
  const { error } = await supabase.from('user_office_languages')
    .upsert({ user_id: userId, business_id: businessId, language: wanted, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) {
    console.warn('[officeLanguage] not saved (is migration 217 applied?):', error.message);
    return { ok: false, status: 503, error: 'Could not save the language — please try again.', code: 'NOT_SAVED' };
  }
  return { ok: true, language: wanted, stored: true };
}

/** The person's saved choice in force (null: none, or no longer one the business uses) — a new device starts in it. */
export async function readOfficeLanguage(businessId: string, userId: string): Promise<string | null> {
  const langs = await businessLanguages(businessId);
  if (!langs.second) return null;
  const raw = (await storedChoices(businessId, [userId])).get(userId);
  return raw === BASE_LANGUAGE || raw === langs.second ? raw : null;
}
