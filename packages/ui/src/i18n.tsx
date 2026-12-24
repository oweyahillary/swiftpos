/**
 * i18n.tsx — the screens' side of ZapTill's languages (docs/SCOPE-MULTILINGUAL.md): ONE provider and ONE toggle for the
 * desktop POS, the web dashboard / web POS and the Android Shop POS (which runs the web POS's screens).
 *
 *   <I18nProvider surface="pos" | "office" second={second language in force | null} businessDefault="en" | "second" person={…}> … </I18nProvider>
 *   usePageLanguage(on)                    a POS screen: <html lang dir> in the screen's language while it shows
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
 * Multilingual phase 5: on the back office a tap is also told to the cloud (onChoose → PUT /api/me/office-language), which
 * writes the person's emails and in-app notifications in it; a device the person never tapped on starts in the language
 * the cloud remembers (remembered). The POS's taps never go there.
 *
 * Two surfaces, kept apart (owner, 2026-12-23 — Arabic tapped on the POS turned the back office right to left with its
 * English words mirrored): the POS (desktop POS, web POS, Android Shop POS) and the back office (the dashboard, the
 * owner phone). Each keeps its own choices on the device, so a tap on one never changes the other — even for the same
 * person (the owner selling with Open POS has one id on both). The provider never touches the page: only a translated
 * screen turns <html lang dir> to its language, with usePageLanguage, and the page goes back to English, left to right,
 * the moment the last such screen goes. The back office is being translated page by page (phase 4): its chrome (the
 * sidebar, the top bar) reads the user's language at once, and each page turns the page right to left only once its own
 * words are moved — never English words mirrored. Outside a provider useI18n is plain English (a screen moved to keys
 * still renders in a test or a window without one).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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

/** Which screens a provider serves: a POS's, or the back office's. Their choices never mix. */
export type LanguageSurface = 'pos' | 'office';

/**
 * The device's memory of one person's choice on one surface. Per person, so a shared POS remembers each cashier's own
 * language; per surface, so the POS and the back office never read each other's (the same id can sign in to both).
 */
export function languageStorageKey(surface: LanguageSurface, person: string | null | undefined): string {
  return `zaptill.lang.${surface}.${person ? String(person) : 'device'}`;
}

function readChoice(surface: LanguageSurface, person: string | null | undefined): string | null {
  try { return window.localStorage.getItem(languageStorageKey(surface, person)); } catch { return null; }
}
const readPosChoice = (person: string | null): string | null => readChoice('pos', person);
/** On a POS: the person's own last choice; else this POS's last tap (the PIN pad, or someone who never tapped). */
export function choiceFor(person: string | null | undefined, read: (p: string | null) => string | null = readPosChoice): string | null {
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
function writeChoice(surface: LanguageSurface, person: string | null | undefined, lang: string): void {
  try { window.localStorage.setItem(languageStorageKey(surface, person), lang); } catch { /* private mode / storage full: this session only */ }
}

export function I18nProvider({ surface, second, businessDefault = 'en', person, remembered = null, onChoose, children }: {
  /** 'pos' — a POS's screens (the signed-in cashier's choice, the POS's last tap before anyone signs in). 'office' — the back office (the signed-in user's own choice only). */
  surface: LanguageSurface;
  /**
   * The business's second language IN FORCE — the admin portal's switch already applied (languages.ts secondLanguageIn).
   * null = English only.
   */
  second: string | null;
  /** What a screen shows until it chooses for itself ("the whole system can be in arabic"). */
  businessDefault?: DefaultLanguageMode;
  /**
   * The back office's signed-in user (null while nobody is: English). A POS passes nothing — its screens name the
   * signed-in cashier with useLanguagePerson.
   */
  person?: string | null;
  /**
   * Multilingual phase 5: the person's back-office language as the cloud keeps it (GET /api/me/office-language) — what a
   * device the person never tapped on starts in. Their own tap on this device still wins.
   */
  remembered?: string | null;
  /**
   * Multilingual phase 5: told the language the person chose with a tap — the back office passes the call that tells the
   * cloud (PUT /api/me/office-language), so their emails and in-app notifications are written in it. The POS passes
   * nothing: a POS's language is the POS's, never the office's.
   */
  onChoose?: (lang: string) => void;
  children: ReactNode;
}) {
  const [signedIn, setSignedIn] = useState<string | null>(null);
  // A POS: the signed-in cashier, falling back to the POS's last tap. The back office: its user only, in its own keys —
  // a tap on a POS in the same browser never changes anyone's back office.
  const onPos = surface === 'pos';
  const who = onPos ? signedIn : (person ?? null);
  const read = useCallback(() => (onPos ? choiceFor(who) : (who ? readChoice('office', who) : null)), [onPos, who]);
  const [choice, setChoice] = useState<string | null>(read);
  // A different person signs in on the same device: show THEIR language, not the last person's.
  useEffect(() => { setChoice(read()); }, [read]);

  const wanted = activeLanguage(choice ?? remembered, second, businessDefault);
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

  const setLanguage = useCallback((next: string) => {
    const chosen = activeLanguage(next, second, businessDefault);
    if (who) writeChoice(surface, who, chosen);   // this person's own, for their next sign-in
    if (onPos) writeChoice('pos', null, chosen);   // and the POS's last tap (the PIN pad, a cashier who never tapped)
    setChoice(chosen);
    if (onChoose) { try { onChoose(chosen); } catch { /* the cloud hears of it next tap; the screen has already switched */ } }
  }, [surface, who, onPos, second, businessDefault, onChoose]);

  const value = useMemo<I18nValue>(() => ({
    lang, dir: translator.dir, second,
    t: (key, vars) => translator.t(key, vars),
    lookup: (key, vars, en) => translator.t(key, vars, en),
    setLanguage,
    toggle: () => setLanguage(toggledLanguage(lang, second)),
  }), [lang, translator, second, setLanguage]);

  return <PersonContext.Provider value={setSignedIn}><I18nContext.Provider value={value}>{children}</I18nContext.Provider></PersonContext.Provider>;
}

/**
 * A translated screen's whole page in its language while `on`: <html lang> (the browser's fonts and hyphenation) and
 * <html dir> (Arabic mirrors). When the screen goes (or `on` turns false) its claim goes with it, and with no translated
 * screen left the page is English, left to right, again — so a screen not translated yet is never laid out right to left.
 *
 * Every translated screen calls it: the POS screens, and (phase 4) each back-office page once its words are moved. Call
 * it inside a provider.
 */
export function usePageLanguage(on = true): void {
  const { lang, dir, lookup } = useI18n();
  // Phase 5: the claim also carries the screen's words, for what is said away from a component (pageSpeech) — a ref, so
  // a new lookup (words loaded) never re-orders the stack.
  const words = useRef(lookup);
  words.current = lookup;
  useEffect(() => {
    if (!on) return;
    const claim = { id: nextClaim++, lang, dir, words };
    pageClaims.push(claim);
    applyPage();
    return () => {
      const at = pageClaims.findIndex((c) => c.id === claim.id);
      if (at >= 0) pageClaims.splice(at, 1);
      applyPage();
    };
  }, [on, lang, dir]);
}

/**
 * The translated screens showing now, in the order they came: the page wears the newest one's language. A stack, not a
 * single owner, so a translated dialog over a translated page, or a page whose tab is translated too, can come and go in
 * any order — the page goes back to English, left to right, only when the LAST translated screen goes.
 */
const pageClaims: Array<{ id: number; lang: string; dir: TextDirection; words: { readonly current: I18nValue['lookup'] } }> = [];
let nextClaim = 1;
function applyPage(): void {
  const top = pageClaims[pageClaims.length - 1];
  const root = document.documentElement;
  root.lang = top ? top.lang : BASE_LANGUAGE;
  root.dir = top ? top.dir : 'ltr';
}

/**
 * Multilingual phase 5: the translated screen showing now — its language and its words — for words made away from a
 * component: a refusal from the cloud said in the screen's language (serverErrors.ts). null with no translated screen
 * showing (an English page: the words stay English).
 */
export function pageSpeech(): { lang: string; lookup: I18nValue['lookup'] } | null {
  const top = pageClaims[pageClaims.length - 1];
  return top ? { lang: top.lang, lookup: top.words.current } : null;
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
