/**
 * methodWords.ts — a payment method's name and reference hint in the screen's language (multilingual phase 2b).
 * The built-in methods (@zaptill/core/paymentCatalogue) have words in the payment word list ('name_<code>', 'ref_<code>');
 * brands (M-Pesa, Glovo, Airtel Money …) and the business's own methods keep the name they have.
 *
 *   const mw = useMethodWords();   mw.name(b.code, b.name)   mw.reference(b.code, b.reference ?? '')
 */
import { useMemo } from 'react';
import { PAY_WORDS } from '@zaptill/core/words/payment';
import { useWords } from './i18n';

type PayKey = keyof typeof PAY_WORDS.en;
const has = (k: string): k is PayKey => Object.prototype.hasOwnProperty.call(PAY_WORDS.en, k);

export interface MethodWords {
  name: (code: string, fallback: string) => string;
  reference: (code: string, fallback: string) => string;
}

export function useMethodWords(): MethodWords {
  const w = useWords(PAY_WORDS);
  return useMemo(() => ({
    name: (code, fallback) => (has(`name_${code}`) ? w(`name_${code}` as PayKey) : fallback),
    // A custom method's hint is the catalogue's generic 'Reference' (paymentCatalogue.ts) — translated as such.
    reference: (code, fallback) => (has(`ref_${code}`) ? w(`ref_${code}` as PayKey)
      : fallback === PAY_WORDS.en.ref_other ? w('ref_other') : fallback),
  }), [w]);
}
