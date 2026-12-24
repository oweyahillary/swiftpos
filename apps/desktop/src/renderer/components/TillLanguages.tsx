import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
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
 *
 * Multilingual phase 5: the manager screens' toggle is also told to the cloud (manage:setOfficeLanguage → PUT
 * /api/me/office-language), which writes that person's emails and in-app notifications in it; on a PC the person never
 * tapped on, the manager screens start in the language the cloud remembers. The POS's toggle never goes there.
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
  // The person's back-office language as the cloud keeps it — only with a second language to choose; offline, an older
  // cloud or main: none (this PC's own memory, then the business default, as before).
  const [remembered, setRemembered] = useState<string | null>(null);
  useEffect(() => {
    setRemembered(null);
    if (!person || !second) return;
    let live = true;
    Promise.resolve(posApi.manage.getOfficeLanguage?.())
      .then((r) => { if (live) setRemembered(r?.language ?? null); })
      .catch(() => { /* offline or an older main */ });
    return () => { live = false; };
  }, [person, second]);
  // A tap is told to the cloud — best-effort: offline, the screen has switched anyway and the next tap tells it again.
  const tellCloud = useCallback((language: string) => {
    if (!person) return;
    void Promise.resolve(posApi.manage.setOfficeLanguage?.(language)).catch(() => { /* told on the next tap */ });
  }, [person]);
  return (
    <I18nProvider surface="office" second={second} businessDefault={businessDefault} person={person}
      remembered={remembered} onChoose={tellCloud}>{children}</I18nProvider>
  );
}
