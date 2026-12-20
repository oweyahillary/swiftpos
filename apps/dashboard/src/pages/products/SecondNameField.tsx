/**
 * Multilingual phase 3 — a menu entry's name in the business's second language (docs/SCOPE-MULTILINGUAL.md §5.4).
 *
 * Shown on every menu editor (a product, a category, a set meal, a variant or add-on group and its options) only while a
 * second language is in force: ZapTill's admin switch on and a language chosen in Settings › Business › Languages
 * (useI18n().second). The owner or the reviewer they appoint types it — ZapTill never translates a menu itself. Empty =
 * the English name is used on the POS screens and printouts.
 *
 * `secondNamePayload` is what a save sends: nothing at all while no second language is in force, so an editor never
 * clears (or is refused) a name typed while the switch was on.
 */
import { useState } from 'react';
import { useI18n } from '@zaptill/ui/i18n';
import { dirOf } from '@zaptill/core/languages';
import type { MessageKey } from '@zaptill/core/messages/index';

/** The save's name_second: `{}` with no second language in force, else the typed name (blank clears it). */
export function secondNamePayload(second: string | null, value: string | null | undefined): { name_second?: string | null } {
  if (!second) return {};
  const s = (value ?? '').replace(/\s+/g, ' ').trim();
  return { name_second: s || null };
}

/** The language's name, as the editor reads it ("Arabic" in English, "العربية" in Arabic). */
export function useSecondLanguageName(): { second: string | null; languageName: string } {
  const { second, t } = useI18n();
  return { second, languageName: second ? t(`lang.name.${second}` as MessageKey) : '' };
}

const INPUT = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors';
const INPUT_COMPACT = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors';

/**
 * The field: a label and an input written in the second language's own direction (Arabic right to left). `compact` is the
 * one-line form inside an option row (no label, the language as the placeholder). Renders nothing without a second
 * language in force.
 */
export default function SecondNameField({ value, onChange, englishName, compact = false, testId = 'name-second' }: {
  value: string;
  onChange: (next: string) => void;
  /** The English name it translates (the placeholder shows it, so the reviewer sees what they are translating). */
  englishName?: string;
  compact?: boolean;
  testId?: string;
}) {
  const { t } = useI18n();
  const { second, languageName } = useSecondLanguageName();
  if (!second) return null;
  const dir = dirOf(second);
  const placeholder = compact
    ? t('product.secondName.compact', { language: languageName })
    : englishName?.trim() ? t('product.secondName.placeholder', { name: englishName.trim() }) : '';
  const input = (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      dir={dir}
      lang={second}
      maxLength={120}
      placeholder={placeholder}
      aria-label={t('product.secondName.label', { language: languageName })}
      data-testid={testId}
      className={compact ? INPUT_COMPACT : INPUT}
    />
  );
  if (compact) return input;
  return (
    <div>
      <label className="block text-sm text-gray-400 mb-1.5">
        {t('product.secondName.label', { language: languageName })} <span className="text-gray-600">{t('product.secondName.optional')}</span>
      </label>
      {input}
      <p className="text-xs text-gray-500 mt-1">{t('product.secondName.hint', { language: languageName })}</p>
    </div>
  );
}

/**
 * A saved entry's second-language name, under its English name in a list (a variant or add-on group, an add-on option):
 * shown in its own direction, with one tap to type or change it — saved at once through `onSave` (the entry's PATCH).
 * Renders nothing without a second language in force.
 */
export function InlineSecondName({ value, onSave, testId = 'inline-name-second' }: {
  value: string | null | undefined;
  onSave: (next: string | null) => Promise<void>;
  testId?: string;
}) {
  const { t } = useI18n();
  const { second, languageName } = useSecondLanguageName();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!second) return null;
  const dir = dirOf(second);
  const save = async () => {
    if (draft === null) return;
    setBusy(true); setError('');
    try {
      await onSave(secondNamePayload(second, draft).name_second ?? null);
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (draft !== null) {
    return (
      <span className="flex items-center gap-2 mt-1" data-testid={testId}>
        <input autoFocus value={draft} dir={dir} lang={second} maxLength={120}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') setDraft(null); }}
          placeholder={t('product.secondName.compact', { language: languageName })}
          aria-label={t('product.secondName.label', { language: languageName })}
          className="flex-1 min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1 text-sm text-white focus:outline-none focus:border-swift" />
        <button type="button" disabled={busy} onClick={() => void save()}
          className="text-xs text-swift-text hover:text-swift-text-hover disabled:opacity-40">{t('product.secondName.save')}</button>
        <button type="button" onClick={() => setDraft(null)} className="text-xs text-gray-500 hover:text-gray-300">✕</button>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </span>
    );
  }
  return (
    <button type="button" onClick={() => setDraft(value ?? '')} data-testid={testId}
      className="block text-xs text-gray-500 hover:text-swift-text-hover text-start mt-0.5"
      title={t('product.secondName.label', { language: languageName })}>
      {value?.trim()
        ? <span dir={dir} lang={second} className="text-gray-400">{value}</span>
        : t('product.secondName.add', { language: languageName })}
    </button>
  );
}
