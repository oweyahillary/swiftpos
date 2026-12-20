/**
 * Settings › Business › Languages (docs/SCOPE-MULTILINGUAL.md). Shown only while ZapTill has switched the feature on for
 * the business in the admin portal (posFeatures 'multilingual' — owner, 2026-12-20: "leave it as a feature on the admin
 * panel i can switch it on or off"); the cloud refuses the writes otherwise too.
 *
 *   - the second language (one per business; English always there)
 *   - the language screens start in ("the whole system can be in arabic"; each till / user still toggles and keeps its own)
 *   - each printout's language: customer receipt, kitchen ticket (food service only — A573), dispatch ticket
 *     ("customer can be english, dispatcher and kitchen arabic")
 *
 * Its own words go through t(), so this section is itself the first screen that reads in the chosen language.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '@zaptill/ui/i18n';
import {
  SECOND_LANGUAGE_KEY, DEFAULT_LANGUAGE_KEY, PRINT_LANGUAGES_KEY, MULTILINGUAL_FEATURE, PRINT_LANGUAGE_MODES,
  languageInfo, secondLanguageChoices, secondLanguageOf, defaultLanguageOf, printLanguagesStored,
  type PrintDocument, type PrintLanguageMode, type PrintLanguages,
} from '@zaptill/core/languages';
import { isFoodService } from '@zaptill/core/businessTerms';
import type { MessageKey } from '@zaptill/core/messages/index';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { LANGUAGES_CHANGED_EVENT } from '../../context/LanguageProviders';

const PRINT_LABEL: Record<PrintDocument, MessageKey> = {
  receipt: 'lang.print.receipt', kitchen: 'lang.print.kitchen', dispatch: 'lang.print.dispatch',
};
const MODE_LABEL: Record<PrintLanguageMode, MessageKey> = { en: 'lang.mode.en', second: 'lang.mode.second', both: 'lang.mode.both' };

const selectCls = 'bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm flex-shrink-0 disabled:opacity-40';

export default function LanguagesSection({ settings, onToast }: {
  /** The business settings already loaded by the Business tab (key → value). */
  settings: Record<string, string>;
  onToast: (msg: string) => void;
}) {
  const { t } = useI18n();
  const { business } = useBusiness();
  const [featureOn, setFeatureOn] = useState<boolean | null>(null);
  const [second, setSecond] = useState<string | null>(() => secondLanguageOf(settings[SECOND_LANGUAGE_KEY]));
  const [startIn, setStartIn] = useState(() => defaultLanguageOf(settings[DEFAULT_LANGUAGE_KEY]));
  const [prints, setPrints] = useState<PrintLanguages>(() => printLanguagesStored(settings[PRINT_LANGUAGES_KEY]));

  useEffect(() => {
    let live = true;
    api.get<Record<string, boolean>>('/api/flags')
      .then((f) => { if (live) setFeatureOn(f?.[MULTILINGUAL_FEATURE] === true); })
      .catch(() => { if (live) setFeatureOn(false); });
    return () => { live = false; };
  }, []);

  if (!featureOn) return null;

  async function save(key: string, value: string): Promise<boolean> {
    try {
      await api.post('/api/business/settings', { key, value });
      window.dispatchEvent(new Event(LANGUAGES_CHANGED_EVENT));   // this dashboard follows at once
      onToast(t('lang.settings.saved'));
      return true;
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not save');
      return false;
    }
  }

  const nameOf = (code: string | null) => (code ? t(`lang.name.${code}` as MessageKey) : '');
  const info = languageInfo(second);
  const documents: PrintDocument[] = isFoodService(business?.type) ? ['receipt', 'kitchen', 'dispatch'] : ['receipt', 'dispatch'];

  return (
    <>
    <section data-testid="languages-section">
      <h3 className="text-white font-semibold">{t('lang.settings.title')}</h3>
      <p className="text-gray-500 text-sm mt-0.5 mb-4">{t('lang.settings.explain')}</p>

      {/* ── The second language ── */}
      <div className="flex items-center justify-between gap-4">
        <label className="text-white text-sm" htmlFor="second-language">{t('lang.settings.second')}</label>
        <select id="second-language" data-testid="second-language" className={selectCls}
          value={second ?? ''}
          onChange={async (e) => {
            const v = e.target.value;
            if (await save(SECOND_LANGUAGE_KEY, v)) setSecond(v || null);
          }}>
          <option value="">{t('lang.settings.none')}</option>
          {secondLanguageChoices().map((l) => (
            <option key={l.code} value={l.code}>
              {l.native} — {nameOf(l.code)}{l.status === 'draft' ? ` (${t('lang.settings.draft')})` : ''}
            </option>
          ))}
        </select>
      </div>
      {info?.status === 'draft' && <p className="text-xs text-amber-400/80 mt-2">{t('lang.settings.draftNote')}</p>}
      {info?.dir === 'rtl' && <p className="text-xs text-gray-500 mt-1">{t('lang.settings.rtlNote', { language: nameOf(second) })}</p>}

      {/* ── What screens start in ── */}
      <div className="flex items-center justify-between gap-4 mt-6">
        <div>
          <label className="text-white text-sm" htmlFor="default-language">{t('lang.settings.default')}</label>
          <p className="text-gray-500 text-xs mt-0.5">{second ? t('lang.settings.defaultNote') : t('lang.settings.needsSecond')}</p>
        </div>
        <select id="default-language" data-testid="default-language" className={selectCls} disabled={!second}
          value={second ? startIn : 'en'}
          onChange={async (e) => {
            const v = e.target.value === 'second' ? 'second' : 'en';
            if (await save(DEFAULT_LANGUAGE_KEY, v)) setStartIn(v);
          }}>
          <option value="en">{nameOf('en')}</option>
          {second && <option value="second">{nameOf(second)}</option>}
        </select>
      </div>

      {/* ── Each printout's language ── */}
      <div className="mt-6">
        <h4 className="text-white text-sm">{t('lang.settings.printouts')}</h4>
        <p className="text-gray-500 text-xs mt-0.5 mb-3">
          {second ? t('lang.settings.printoutsNote', { language: nameOf(second) }) : t('lang.settings.needsSecond')}
        </p>
        <div className="grid gap-3">
          {documents.map((doc) => (
            <div key={doc} className="flex items-center justify-between gap-4">
              <span className="text-gray-300 text-sm">{t(PRINT_LABEL[doc])}</span>
              <select data-testid={`print-language-${doc}`} className={selectCls} disabled={!second}
                value={second ? prints[doc] : 'en'}
                onChange={async (e) => {
                  const next: PrintLanguages = { ...prints, [doc]: e.target.value as PrintLanguageMode };
                  if (await save(PRINT_LANGUAGES_KEY, JSON.stringify(next))) setPrints(next);
                }}>
                {PRINT_LANGUAGE_MODES.map((m) => (
                  <option key={m} value={m}>{t(MODE_LABEL[m], { language: nameOf(second) })}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
    </section>
    <div className="border-t border-gray-800" />
    </>
  );
}
