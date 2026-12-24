/**
 * Multilingual (docs/SCOPE-MULTILINGUAL.md) — the web's two language providers. Siblings, never nested, each on its own
 * surface (its own choices on the device — a tap on one never changes the other):
 *
 *   DashboardLanguages — the back office: the owner dashboard (and the owner phone app, which mounts it). The second
 *     language in force is read from the business's settings and the admin portal's switches; each SIGNED-IN USER keeps
 *     their own choice. Phase 4 translates the back office page by page: the chrome (sidebar, phone tabs) reads the
 *     user's language at once, and each page whose words are moved calls usePageLanguage itself — so only a translated
 *     page turns the whole page right to left, never one still in English.
 *
 *   PosLanguages — the web POS and the Android Shop POS (which runs the web POS's screens). Fed by /api/pos/init through
 *     rememberPosLanguages (usePOSData), cached on the device so the PIN pad shows the last-known language offline. The
 *     choice is the signed-in CASHIER's (POSAuthProvider names them with useLanguagePerson), the POS's last tap before
 *     anyone signs in — owner, 2026-12-20: "its the cashier today he might want english tomorrow". Its screens turn the
 *     page to their language (Arabic: right to left) while they show; leaving for the dashboard turns it back.
 *
 * With no second language in force (none chosen, or the admin portal's switch off) both are plain English.
 *
 * Multilingual phase 5: the back office's tap is also told to the cloud (PUT /api/me/office-language, migration 217) —
 * the person's emails and in-app notifications are written in it — and a device the person never tapped on starts in the
 * language the cloud remembers. The web POS's taps never go there (a POS's language is the POS's).
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { I18nProvider, usePageLanguage } from '@zaptill/ui/i18n';
import { defaultLanguageOf, secondLanguageIn, businessNameLines, SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY,
  type BusinessNameLine, type DefaultLanguageMode } from '@zaptill/core/languages';
import { useAuth } from './AuthContext';
import { useBusiness } from './BusinessContext';
import { api } from '../lib/api';
import { readPosLanguages, POS_LANGUAGES_EVENT, type PosLanguageCache } from '../lib/posLanguageCache';

/** Settings › Business › Languages fires this after a save, so the dashboard follows at once. */
export const LANGUAGES_CHANGED_EVENT = 'zaptill:languages-changed';

export function DashboardLanguages({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { business } = useBusiness();
  const [second, setSecond] = useState<string | null>(null);
  const [businessDefault, setBusinessDefault] = useState<DefaultLanguageMode>('en');
  // Multilingual phase 5: the person's back-office language as the cloud keeps it — a device they never tapped on starts
  // in it; their tap here is told to the cloud, which writes their emails and notifications in it.
  const [remembered, setRemembered] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user || !business) { setSecond(null); setBusinessDefault('en'); setRemembered(null); return; }
    try {
      const [flags, rows] = await Promise.all([
        api.get<Record<string, boolean>>('/api/flags'),
        api.get<Array<{ key: string; value: string }>>('/api/business/settings'),
      ]);
      const map: Record<string, string> = {};
      for (const r of rows ?? []) map[r.key] = r.value;
      const inForce = secondLanguageIn(flags, map[SECOND_LANGUAGE_KEY]);
      setSecond(inForce);
      setBusinessDefault(defaultLanguageOf(map[DEFAULT_LANGUAGE_KEY]));
      // Only with a second language there is a choice to remember; an older cloud (404) or no table yet: none.
      if (inForce) api.get<{ language: string | null }>('/api/me/office-language')
        .then((r) => setRemembered(r?.language ?? null)).catch(() => setRemembered(null));
      else setRemembered(null);
    } catch {
      // A role that may not read the settings, or no network: English, as before.
      setSecond(null);
      setBusinessDefault('en');
    }
  }, [user, business]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const on = () => { void load(); };
    window.addEventListener(LANGUAGES_CHANGED_EVENT, on);
    return () => window.removeEventListener(LANGUAGES_CHANGED_EVENT, on);
  }, [load]);

  return (
    <I18nProvider surface="office" second={second} businessDefault={businessDefault} person={user?.id ?? null}
      remembered={remembered} onChoose={saveOfficeLanguage}>{children}</I18nProvider>
  );
}

/**
 * Multilingual phase 5: tell the cloud the language this person chose for the back office — their emails and in-app
 * notifications are written in it. Best-effort: offline, or an older cloud, the screen has switched anyway and the next
 * tap tells it again.
 */
function saveOfficeLanguage(language: string): void {
  void api.put('/api/me/office-language', { language }).catch(() => { /* told on the next tap */ });
}

// ── The web POS ──────────────────────────────────────────────────────────────────────────────────────────────────
// The device cache lives in lib/posLanguageCache.ts (the printouts read it too); re-exported for usePOSData.
export { rememberPosLanguages } from '../lib/posLanguageCache';

export function PosLanguages({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PosLanguageCache>(() => readPosLanguages());
  useEffect(() => {
    const on = (e: Event) => setState((e as CustomEvent<PosLanguageCache>).detail ?? readPosLanguages());
    window.addEventListener(POS_LANGUAGES_EVENT, on);
    return () => window.removeEventListener(POS_LANGUAGES_EVENT, on);
  }, []);
  return <I18nProvider surface="pos" second={state.second} businessDefault={state.defaultLanguage}><PosPage>{children}</PosPage></I18nProvider>;
}

/** Every screen under /pos is a POS screen: the page reads in the POS's language while one shows. */
function PosPage({ children }: { children: ReactNode }) {
  usePageLanguage();
  return <>{children}</>;
}

/**
 * Owner, 2026-12-21: the business's names in the owner's order, as the web POS / Shop POS last heard them — kept on the
 * device, so the sign-in screen shows them offline. `hasLogo` = the client's logo shows above them ("Logo only" then
 * shows none). Follows a new /api/pos/init at once.
 */
export function usePosNameLines(english: string, hasLogo: boolean): BusinessNameLine[] {
  const [cache, setCache] = useState(() => readPosLanguages());
  useEffect(() => {
    const on = () => setCache(readPosLanguages());
    window.addEventListener(POS_LANGUAGES_EVENT, on);
    return () => window.removeEventListener(POS_LANGUAGES_EVENT, on);
  }, []);
  return businessNameLines({ order: cache.businessNameOrder, english, second: cache.second, shown: cache.businessNameSecond, hasLogo });
}
