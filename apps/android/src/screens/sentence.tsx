/**
 * sentence — a sentence of the words with one part drawn differently (bold, code). The words keep the part's place as
 * `{name}` in every language (Arabic puts it elsewhere than English), so the screen passes SLOT there and the node in.
 *
 *   sentenceWith(w('changeLater', { reset: SLOT }), <strong>{w('resetApp')}</strong>)
 */
import type { ReactNode } from 'react';

/** Stands in the words where the node goes (an invisible separator, never typed). */
export const SLOT = '\u2063';

export function sentenceWith(text: string, node: ReactNode): ReactNode {
  const at = text.indexOf(SLOT);
  if (at < 0) return text;
  return <>{text.slice(0, at)}{node}{text.slice(at + SLOT.length)}</>;
}
