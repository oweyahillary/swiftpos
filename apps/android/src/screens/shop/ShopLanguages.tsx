/**
 * ShopLanguages — the Shop POS's own screens (the PIN pad, the sync / away / print strips, starting up) in the POS's
 * language (docs/SCOPE-MULTILINGUAL.md), as the web POS screens it runs are (their own PosLanguages, inside).
 *
 * The business's languages are the ones the web POS screens last heard from /api/pos/init and keep on this tablet
 * (core languages POS_LANGUAGES_CACHE_KEY — offline too), read again when they change (POS_LANGUAGES_EVENT). The choice
 * is the POS surface's: the cashier's last tap, the PIN pad showing the POS's last tap.
 *
 * Until the POS's first sign-in (the intro, "What is this device?", joining) no business language is known: the
 * phone's own language when ZapTill has it (Arabic or Kiswahili, shown first, with the toggle back to English), else
 * English. Around every screen of the app but the owner's phone, which runs the dashboard's own languages.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { I18nProvider, usePageLanguage } from '@zaptill/ui/i18n';
import { loadErrorWords } from '@zaptill/ui/serverErrors';
import { defaultLanguageOf, deviceSecondLanguage, POS_LANGUAGES_CACHE_KEY, POS_LANGUAGES_EVENT, type DefaultLanguageMode } from '@zaptill/core/languages';

interface ShopLanguageState { second: string | null; businessDefault: DefaultLanguageMode }

function readShopLanguages(): ShopLanguageState {
  try {
    const v = JSON.parse(localStorage.getItem(POS_LANGUAGES_CACHE_KEY) ?? 'null') as { second?: unknown; defaultLanguage?: unknown } | null;
    if (!v) return phoneLanguage();
    const second = typeof v?.second === 'string' && v.second ? v.second : null;
    return { second, businessDefault: defaultLanguageOf(v?.defaultLanguage) };
  } catch { return phoneLanguage(); }
}

/** Before the POS has heard its business's languages: the phone's own, first, when ZapTill has it. */
function phoneLanguage(): ShopLanguageState {
  const second = deviceSecondLanguage(typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);
  return { second, businessDefault: second ? 'second' : 'en' };
}

export default function ShopLanguages({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ShopLanguageState>(readShopLanguages);
  useEffect(() => {
    const on = () => setState(readShopLanguages());
    window.addEventListener(POS_LANGUAGES_EVENT, on);
    return () => window.removeEventListener(POS_LANGUAGES_EVENT, on);
  }, []);
  // The cloud's refusals (a PIN refused for a licence, a shared PIN) said in that language too: their words, ahead.
  useEffect(() => { if (state.second) void loadErrorWords(); }, [state.second]);
  return <I18nProvider surface="pos" second={state.second} businessDefault={state.businessDefault}>{children}</I18nProvider>;
}

/** A Shop POS screen of its own (the PIN pad): the page reads in the POS's language, right to left for Arabic. */
export function ShopPage({ children }: { children: ReactNode }) {
  usePageLanguage();
  return <>{children}</>;
}
