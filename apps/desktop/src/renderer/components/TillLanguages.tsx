import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { I18nProvider } from '@zaptill/ui/i18n';
import type { DefaultLanguageMode } from '@zaptill/core/languages';
import { posApi } from '../lib/posApi';

/**
 * Multilingual (docs/SCOPE-MULTILINGUAL.md) — the desktop's languages around every screen.
 *
 * The business's second language (in force: the admin portal's switch applied in main) and its default come from main's
 * cache — offline too — and are read again after every pull (onCatalogueChanged, as the category layout), so the owner's
 * change reaches an open till without a restart.
 *
 * Two surfaces, as on the web (packages/ui/src/i18n.tsx):
 *   - TillLanguages, around every screen: the POS surface. The choice is the signed-in CASHIER's (App names them with
 *     useLanguagePerson): owner, 2026-12-20 — "its the cashier today he might want english tomorrow … or based on the
 *     client they are serving". Each cashier's last tap is kept on this PC; the PIN pad shows the POS's last tap.
 *   - OfficeLanguages, around the manager screens (the desktop's back office, phase 4): the signed-in person's own back-
 *     office choice, with its own toggle in the manager sidebar — a tap on the POS never changes it, nor the other way.
 *
 * Only a translated screen turns the page to its language (usePageLanguage): the PIN pad and the POS (App), and each
 * manager page once its words are moved.
 */
interface BusinessLanguages { second: string | null; businessDefault: DefaultLanguageMode }
const BusinessLanguagesContext = createContext<BusinessLanguages>({ second: null, businessDefault: 'en' });

export default function TillLanguages({ children }: { children: ReactNode }) {
  const [langs, setLangs] = useState<BusinessLanguages>({ second: null, businessDefault: 'en' });

  useEffect(() => {
    let live = true;
    const load = () => posApi.pos.languages()
      .then((r) => { if (!live || !r) return; setLangs({ second: r.second ?? null, businessDefault: r.defaultLanguage ?? 'en' }); })
      .catch(() => { /* an older main or no database yet: English, as before */ });
    void load();
    const off = posApi.pos.onCatalogueChanged(load);
    return () => { live = false; off?.(); };
  }, []);

  return (
    <BusinessLanguagesContext.Provider value={langs}>
      <I18nProvider surface="pos" second={langs.second} businessDefault={langs.businessDefault}>{children}</I18nProvider>
    </BusinessLanguagesContext.Provider>
  );
}

/** The manager screens: the business's languages, the signed-in person's own back-office choice. */
export function OfficeLanguages({ person, children }: { person: string | null; children: ReactNode }) {
  const { second, businessDefault } = useContext(BusinessLanguagesContext);
  return <I18nProvider surface="office" second={second} businessDefault={businessDefault} person={person}>{children}</I18nProvider>;
}
