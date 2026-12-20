/**
 * i18n.tsx — the screens' side of ZapTill's languages (docs/SCOPE-MULTILINGUAL.md): ONE provider and ONE toggle for the
 * desktop POS, the web dashboard / web POS and the Android Shop POS (which runs the web POS's screens).
 *
 *   <I18nProvider second={second language in force | null} businessDefault="en" | "second" person={…}> … </I18nProvider>
 *   const { t, lang, dir } = useI18n();   t('lang.toggle.title')
 *   <LanguageToggle className="…" />       one tap: English ⇄ the second language (renders nothing without one)
 *
 * The choice is remembered on this device (localStorage): on the desktop till for the TILL itself (the whole business
 * can be in Arabic while one till runs in English, or the other way round — owner, 2026-12-20); on the dashboard for the
 * signed-in user. Until a till or user chooses, the business default shows. With no second language in force (none
 * chosen, or the admin portal's switch off) everything is English and the toggle is absent.
 *
 * The provider sets <html lang dir>, so the whole page reads right to left in Arabic. Outside a provider useI18n is
 * plain English (a screen moved to keys still renders in a test or a window without one).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { createTranslator, type MessageEntry, type MessageVars, type Translator } from '@zaptill/core/i18n';
import { sayWith, type Say, type WordEntries, type WordSet } from '@zaptill/core/words/define';
import { activeLanguage, BASE_LANGUAGE, languageInfo, toggledLanguage, type DefaultLanguageMode, type TextDirection } from '@zaptill/core/languages';
import { BASE_CATALOGUES, loadCatalogue, type MessageKey } from '@zaptill/core/messages/index';
import type { MessageCatalogue } from '@zaptill/core/i18n';
import { itemName, type NamedRow } from '@zaptill/core/itemNames';   // multilingual phase 3

export interface I18nValue {
  /** The language the screen shows now. */
  lang: string;
  dir: TextDirection;
  /** The business's second language (null = English only). */
  second: string | null;
  /** The words for a key, in the screen's language (English for any word not translated yet). */
  t: (key: MessageKey, vars?: MessageVars) => string;
  /** Any key, with the English handed in — what useWords reads a screen's word list through. */
  lookup: (key: string, vars?: MessageVars, english?: MessageEntry) => string;
  /** Show this language (English or the second; anything else reads as English). Remembered for this person. */
  setLanguage: (lang: string) => void;
  /** One tap: English ⇄ the second language. */
  toggle: () => void;
}

const english: Translator = createTranslator(BASE_LANGUAGE, BASE_CATALOGUES);
const ENGLISH_ONLY: I18nValue = {
  lang: BASE_LANGUAGE, dir: 'ltr', second: null,
  t: (key, vars) => english.t(key, vars),
  lookup: (key, vars, en) => english.t(key, vars, en),
  setLanguage: () => {}, toggle: () => {},
};

const I18nContext = createContext<I18nValue>(ENGLISH_ONLY);

/** The device's memory of one person's choice. Per person, so a shared till remembers each cashier's own language. */
export function languageStorageKey(person: string | null | undefined): string {
  return `zaptill.lang.${person ? String(person) : 'device'}`;
}

function readChoice(person: string | null | undefined): string | null {
  try { return window.localStorage.getItem(languageStorageKey(person)); } catch { return null; }
}
function writeChoice(person: string | null | undefined, lang: string): void {
  try { window.localStorage.setItem(languageStorageKey(person), lang); } catch { /* private mode / storage full: this session only */ }
}

export function I18nProvider({ second, businessDefault = 'en', person, children }: {
  /**
   * The business's second language IN FORCE — the admin portal's switch already applied (languages.ts secondLanguageIn).
   * null = English only.
   */
  second: string | null;
  /** What a screen shows until it chooses for itself ("the whole system can be in arabic"). */
  businessDefault?: DefaultLanguageMode;
  /**
   * Whose choice to remember on this device: the desktop till passes null — the TILL's own (owner, 2026-12-20: "a single
   * till can operate in english or vice versa"); the dashboard passes the signed-in user's id.
   */
  person?: string | null;
  children: ReactNode;
}) {
  const [choice, setChoice] = useState<string | null>(() => readChoice(person));
  // A different user signs in on the same browser: show THEIR language, not the last user's.
  useEffect(() => { setChoice(readChoice(person)); }, [person]);

  const wanted = activeLanguage(choice, second, businessDefault);
  // English is always here; another language's words load the first time it is shown (its own chunk, bundled with the
  // app — offline is fine). Until they arrive the screen reads English, never a key.
  const [catalogues, setCatalogues] = useState<Readonly<Record<string, MessageCatalogue>>>(BASE_CATALOGUES);
  useEffect(() => {
    if (catalogues[wanted]) return;
    let live = true;
    loadCatalogue(wanted).then((cat) => {
      if (live && cat) setCatalogues((had) => (had[wanted] ? had : { ...had, [wanted]: cat }));
    }).catch(() => { /* a chunk that failed to load: English stays; the next switch tries again */ });
    return () => { live = false; };
  }, [wanted, catalogues]);
  // The page changes language (and direction) only once the words are here: never English words laid out right to left.
  const lang = catalogues[wanted] ? wanted : BASE_LANGUAGE;
  const translator = useMemo(() => createTranslator(lang, catalogues), [lang, catalogues]);

  // The whole page follows: Arabic mirrors (dir=rtl), and lang lets the browser pick the right fonts and hyphenation.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = translator.dir;
  }, [lang, translator.dir]);

  const setLanguage = useCallback((next: string) => {
    const chosen = activeLanguage(next, second, businessDefault);
    writeChoice(person, chosen);
    setChoice(chosen);
  }, [person, second, businessDefault]);

  const value = useMemo<I18nValue>(() => ({
    lang, dir: translator.dir, second,
    t: (key, vars) => translator.t(key, vars),
    lookup: (key, vars, en) => translator.t(key, vars, en),
    setLanguage,
    toggle: () => setLanguage(toggledLanguage(lang, second)),
  }), [lang, translator, second, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** The screen's language and its words. Plain English outside a provider. */
export function useI18n(): I18nValue {
  return useContext(I18nContext);
}

/**
 * A screen's word list (@zaptill/core/words/*) in the screen's language:
 *   const w = useWords(PAY_WORDS);   w('title')   w('items', { count })
 */
export function useWords<E extends WordEntries>(set: WordSet<string, E>): Say<E> {
  const { lookup } = useI18n();
  return useMemo(() => sayWith(set, lookup), [set, lookup]);
}

/**
 * Multilingual phase 3: a menu row's name as this screen shows it — the owner's second-language name (name_second) while
 * the screen is in that language and one was typed, else the English name. Products, categories, sizes and add-ons.
 */
export function useItemName(): (row: NamedRow) => string {
  const { lang } = useI18n();
  return useCallback((row: NamedRow) => itemName(row, lang !== BASE_LANGUAGE), [lang]);
}

/**
 * The one-tap switch. Shows the language it switches TO, in that language's own name ("العربية" / "English") — a
 * cashier who cannot read the current language still recognises their own. Nothing when the business has no second
 * language.
 */
export function LanguageToggle({ className, style, testId = 'language-toggle' }: {
  className?: string;
  /** For a screen styled inline (the web POS header). */
  style?: CSSProperties;
  testId?: string;
}) {
  const { lang, second, toggle, t } = useI18n();
  if (!second) return null;
  const target = toggledLanguage(lang, second);
  const targetName = languageInfo(target)?.native ?? target;
  return (
    <button
      type="button"
      onClick={toggle}
      data-testid={testId}
      title={t('lang.toggle.to', { language: targetName })}
      aria-label={t('lang.toggle.to', { language: targetName })}
      lang={target}
      dir={languageInfo(target)?.dir ?? 'ltr'}
      className={className}
      style={style}
    >
      {targetName}
    </button>
  );
}
