import { useEffect, useState, type ReactNode } from 'react';
import { I18nProvider } from '@zaptill/ui/i18n';
import type { DefaultLanguageMode } from '@zaptill/core/languages';
import { posApi } from '../lib/posApi';

/**
 * Multilingual (docs/SCOPE-MULTILINGUAL.md) — the desktop till's languages around every screen.
 *
 * The business's second language (in force: the admin portal's switch applied in main) and its default come from main's
 * cache — offline too — and are read again after every pull (onCatalogueChanged, as the category layout), so the owner's
 * change reaches an open till without a restart. The till's OWN choice (English or the second) is kept on this PC
 * (person = null: the till's, not a cashier's) — owner, 2026-12-20: "the whole system can be in arabic but a single till
 * can operate in english or vice versa".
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

  return <I18nProvider second={second} businessDefault={businessDefault} person={null}>{children}</I18nProvider>;
}
