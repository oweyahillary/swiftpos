/**
 * i18n.tsx — the screens' side of ZapTill's languages (docs/SCOPE-MULTILINGUAL.md): ONE provider and ONE toggle for the
 * desktop POS, the web dashboard / web POS and the Android Shop POS (which runs the web POS's screens).
 *
 *   <I18nProvider second={second language in force | null} businessDefault="en" | "second" person={…}> … </I18nProvider>
 *   const { t, lang, dir } = useI18n();   t('lang.toggle.title')
 *   <LanguageToggle className="…" />       one tap: English ⇄ the second language (renders nothing without one)
 *
 * The choice is the PERSON's, remembered on this device (localStorage) — owner, 2026-12-20: "its the cashier today he
 * might want english tomorrow … or based on the client they are serving". On a POS the cashier taps whenever they like;
 * the screen that knows who signed in says so (useLanguagePerson), and the POS then opens in THAT cashier's own last
 * choice. Nobody sets anything up. Before anyone signs in (the PIN pad), or for a cashier who never tapped, the POS's own
 * last tap shows; failing that, the business default. On the dashboard the person is the signed-in user. With no second
 * language in force (none chosen, or the admin portal's switch off) everything is English and the toggle is absent.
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
/** The person's own last choice; else this device's last tap (the PIN pad, or someone who never tapped). */
export function choiceFor(person: string | null | undefined, read: (p: string | null) => string | null = readChoice): string | null {
  return (person ? read(person) : null) ?? read(null);
}

/** Lets a screen that knows who signed in tell the provider (useLanguagePerson). */
const PersonContext = createContext<(person: string | null) => void>(() => {});

/**
 * The POS screens call this with the signed-in cashier's id (null when nobody is): the screens then show that cashier's
 * own last language, and their taps are remembered for them. The dashboard does not need it (its provider is given the
 * signed-in user).
 */
export function useLanguagePerson(person: string | null | undefined): void {
  const set = useContext(PersonContext);
  useEffect(() => {
    set(person ? String(person) : null);
    return () => set(null);
  }, [person, set]);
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
   * Whose choice to remember on this device: the dashboard passes the signed-in user's id. A POS passes nothing — its
   * selling screens name the signed-in cashier with useLanguagePerson.
   */
  person?: string | null;
  children: ReactNode;
}) {
  const [signedIn, setSignedIn] = useState<string | null>(null);
  // A POS (no person given): the signed-in cashier, falling back to the device's last tap. The dashboard: its user only —
  // a tap on a POS in the same browser never changes someone's dashboard.
  const onPos = person === undefined || person === null;
  const who = onPos ? signedIn : person;
  const read = useCallback(() => (onPos ? choiceFor(who) : readChoice(who)), [onPos, who]);
  const [choice, setChoice] = useState<string | null>(read);
  // A different person signs in on the same device: show THEIR language, not the last person's.
  useEffect(() => { setChoice(read()); }, [read]);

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
    if (who) writeChoice(who, chosen);   // this person's own, for their next sign-in
    if (onPos) writeChoice(null, chosen);   // and the POS's last tap (the PIN pad, a cashier who never tapped)
    setChoice(chosen);
  }, [who, onPos, second, businessDefault]);

  const value = useMemo<I18nValue>(() => ({
    lang, dir: translator.dir, second,
    t: (key, vars) => translator.t(key, vars),
    lookup: (key, vars, en) => translator.t(key, vars, en),
    setLanguage,
    toggle: () => setLanguage(toggledLanguage(lang, second)),
  }), [lang, translator, second, setLanguage]);

  return <PersonContext.Provider value={setSignedIn}><I18nContext.Provider value={value}>{children}</I18nContext.Provider></PersonContext.Provider>;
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
