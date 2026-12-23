import { useEffect, useState, type ReactNode } from 'react';
import { I18nProvider } from '@zaptill/ui/i18n';
import type { DefaultLanguageMode } from '@zaptill/core/languages';
import { posApi } from '../lib/posApi';

/**
 * Multilingual (docs/SCOPE-MULTILINGUAL.md) — the desktop till's languages around every screen.
 *
 * The business's second language (in force: the admin portal's switch applied in main) and its default come from main's
 * cache — offline too — and are read again after every pull (onCatalogueChanged, as the category layout), so the owner's
 * change reaches an open till without a restart. The choice is the signed-in CASHIER's (App names them with
 * useLanguagePerson): owner, 2026-12-20 — "its the cashier today he might want english tomorrow … or based on the client
 * they are serving". Each cashier's last tap is kept on this PC; the PIN pad shows the POS's last tap.
 *
 * The provider wraps the manager and tech screens too (they read `second` for the menu's second names), but only the
 * PIN pad and the POS turn the page to the language (App: usePageLanguage) — the back office stays English, left to right.
 */
export default function TillLanguages({ children }: { children: ReactNode }) {
  const [second, setSecond] = useState<string | null>(null);
  const [businessDefault, setBusinessDefault] = useState<DefaultLanguageMode>('en');

  useEffect(() => {
    let live = true;
    const load = () => posApi.pos.languages()
      .then((r) => { if (!live || !r) return; setSecond(r.second ?? null); setBusinessDefault(r.defaultLanguage ?? 'en'); })
      .catch(() => { /* an older main or no database yet: English, as before */ });
    void load();
    const off = posApi.pos.onCatalogueChanged(load);
    return () => { live = false; off?.(); };
  }, []);

  return <I18nProvider surface="pos" second={second} businessDefault={businessDefault}>{children}</I18nProvider>;
}
