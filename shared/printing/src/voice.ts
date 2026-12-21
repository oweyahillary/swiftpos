/**
 * voice — how render.ts says a line in the printout's language(s) (docs/SCOPE-MULTILINGUAL.md §5.3).
 *
 *   English or Kiswahili only   printer text, laid out exactly as before (English is byte for byte the old paper)
 *   Arabic only                 every line drawn (scriptRaster.ts), MIRRORED: labels and names on the right, amounts on
 *                               the left — an Arabic receipt reads right to left all the way down
 *   both ("each line in English with the second language under it; totals once")
 *                               the English line as printer text, then the same words in the second language under it —
 *                               labels only, never a second amount
 *
 * Text a person typed (the business name, the owner's header and footer, a product's name until phase 3) is printed as it
 * is; only ZapTill's own words change language.
 */

import type { DocBuilder, Align, Size, ScriptPart } from './document';
import { center, pair, sanitize } from './layout';
import { ENGLISH_PRINT, type PrintLanguage, type PrintWordKey, type PrintWordVars, type PrintLanguagesByKind, type PrintoutKind } from './words';

/** The paper's printable dots across: 576 on 80 mm, 384 on 58 mm (203 dpi heads). */
export function paperDots(paperWidthMm: 58 | 80): number {
  return paperWidthMm === 80 ? 576 : 384;
}

export interface TextOpts { align?: Align; size?: Size; bold?: boolean }

/** A line's values — or, where a value is itself a word (the order type), what it is in each language. */
export type VarsFor = PrintWordVars | ((lang: PrintLanguage) => PrintWordVars);

/**
 * The values a second-language line KEEPS ("totals once"): a rate, a count and the order type are part of its words;
 * every other value (an amount, a bill number, a name, a time) is printed once, on the line above.
 */
const GLOSS_KEEPS = new Set(['rate', 'count', 'type']);

/** A printout's languages, in print order; English when the caller set none. */
export function languagesFor(languages: PrintLanguagesByKind | undefined, kind: PrintoutKind): PrintLanguage[] {
  const list = (languages?.[kind] ?? []).filter((l): l is PrintLanguage => !!l && typeof l.say === 'function');
  if (!list.length) return [ENGLISH_PRINT];
  // A second language that is the first one again adds nothing.
  return list.filter((l, i) => list.findIndex((m) => m.code === l.code) === i);
}

export class Voice {
  readonly primary: PrintLanguage;
  /** The languages printed UNDER each line ("both"). */
  readonly glosses: PrintLanguage[];
  /** The primary language is drawn (Arabic): every line is an image, mirrored for right to left. */
  readonly drawn: boolean;
  readonly rtl: boolean;
  private readonly dots: number;

  constructor(private readonly d: DocBuilder, readonly cols: number, paperWidthMm: 58 | 80, languages: PrintLanguage[]) {
    this.primary = languages[0] ?? ENGLISH_PRINT;
    this.glosses = languages.slice(1);
    this.drawn = !this.primary.latin;
    this.rtl = this.drawn && this.primary.dir === 'rtl';
    this.dots = paperDots(paperWidthMm);
  }

  /** The words in the primary language. */
  say(key: PrintWordKey, vars?: VarsFor): string {
    return this.primary.say(key, varsIn(vars, this.primary));
  }

  /** The words in English (a drawn line's twin, printed if nothing draws it). */
  english(key: PrintWordKey, vars?: VarsFor): string {
    return ENGLISH_PRINT.say(key, varsIn(vars, ENGLISH_PRINT));
  }

  /** A second language's words for a line: its labels, the values it keeps (GLOSS_KEEPS) — the rest blank, trimmed. */
  glossSay(g: PrintLanguage, key: PrintWordKey, vars?: VarsFor): string {
    const all = varsIn(vars, g);
    if (!all) return g.say(key);
    const kept: PrintWordVars = {};
    for (const [k, val] of Object.entries(all)) kept[k] = GLOSS_KEEPS.has(k) ? val : '';
    return g.say(key, kept).replace(/\s{2,}/g, ' ').replace(/\s*\(#\)\s*/g, ' ').trim();
  }

  /**
   * A point `chars` columns in from the reading START of the line (0 = the start edge) — the left on English paper, the
   * right on Arabic. `anchor` 'start' keeps the text on that side of the point.
   */
  at(chars: number, anchor: 'start' | 'end' | 'center', lang: PrintLanguage = this.primary): Pick<ScriptPart, 'x' | 'anchor'> {
    const f = Math.max(0, Math.min(1, chars / this.cols));
    const rtl = lang.dir === 'rtl' && !lang.latin;
    const x = rtl ? 1 - f : f;
    if (anchor === 'center') return { x, anchor: 'center' };
    const startSide: Align = rtl ? 'right' : 'left';
    const endSide: Align = rtl ? 'left' : 'right';
    return { x, anchor: anchor === 'start' ? startSide : endSide };
  }

  /** One drawn line in `lang` (ScriptBlock). */
  draw(lang: PrintLanguage, parts: ScriptPart[], opts: TextOpts, fallback: string | null, fallbackAlign: Align = 'left'): void {
    this.d.script({
      parts: parts.filter((p) => p.text !== ''),
      dir: lang.dir, lang: lang.code, size: opts.size ?? 'normal', bold: opts.bold ?? false,
      widthDots: this.dots, fallback: fallback === null ? null : sanitize(fallback).slice(0, this.cols), fallbackAlign,
    });
  }

  /** The words drawn from the start edge (Arabic: the right), `indent` columns in, wrapping when too long. */
  drawStart(text: string, opts: TextOpts, fallback: string | null, indent = 0): void {
    this.draw(this.primary, [{ text, ...this.at(indent, 'start') }], opts, fallback);
  }

  /**
   * The same words in each second language, under the line ("both"): Kiswahili as text, Arabic drawn. Normal size. Placed
   * by the LINE's layout (the English one above it), so each word sits under the words it translates.
   */
  gloss(key: PrintWordKey, vars?: VarsFor, shape: 'start' | 'center' = 'start', opts: TextOpts = {}): void {
    for (const g of this.glosses) {
      const text = this.glossSay(g, key, vars);
      if (g.latin) {
        this.d.line(shape === 'center' ? center(this.cols, text) : sanitize(text).slice(0, this.cols), { bold: opts.bold });
      } else {
        this.draw(g, [{ text, ...(shape === 'center' ? { x: 0.5, anchor: 'center' as Align } : this.at(0, 'start')) }],
          { bold: opts.bold }, null);
      }
    }
  }

  /**
   * Text a person typed, centred, whatever the printout's language — the business's name in its second language (client,
   * 2026-12-21: "their arabic name above their english name"). Latin letters print as printer text; any other script is
   * drawn. Undrawn (a printer path with no drawing), it prints `fallback` instead — null = nothing (the English name beside
   * it still names the business).
   */
  typedCentred(text: string, lang: string, dir: 'ltr' | 'rtl', opts: TextOpts = {}, fallback: string | null = null): void {
    if (/^[\x20-\x7e]*$/.test(text)) { this.d.line(center(this.cols, text), { bold: opts.bold }); return; }
    this.d.script({
      parts: [{ text, x: 0.5, anchor: 'center' }], dir, lang, size: opts.size ?? 'normal', bold: opts.bold ?? false,
      widthDots: this.dots, fallback: fallback === null ? null : sanitize(fallback).slice(0, this.cols), fallbackAlign: 'center',
    });
  }

  // ── The shapes a printout's lines take ────────────────────────────────────────────────────────────────────────────

  /** A second language's line under the English one, as printer text (a Latin second language). */
  glossText(text: string): void {
    this.d.line(sanitize(text).slice(0, this.cols));
  }

  /** A banner (VOID, Duplicate Print): centred, as large as asked. */
  banner(key: PrintWordKey, opts: TextOpts): void {
    const text = this.say(key);
    if (!this.drawn) this.d.line(text, { ...opts, align: 'center' });
    else this.draw(this.primary, [{ text, x: 0.5, anchor: 'center' }], opts, this.english(key), 'center');
    this.gloss(key, undefined, 'center', { bold: opts.bold });
  }

  /** A centred line of ZapTill's words (PIN, Tel, TAX RECEIPT UPON REQUEST). */
  centred(key: PrintWordKey, vars?: VarsFor): void {
    const text = this.say(key, vars);
    if (!this.drawn) this.d.line(center(this.cols, text));
    else this.draw(this.primary, [{ text, x: 0.5, anchor: 'center' }], {}, center(this.cols, this.english(key, vars)));
    this.gloss(key, vars, 'center');
  }

  /**
   * A line of words from the start edge (Type, Bill No., Cashier…). `lay` is how printer text lays it out (one row, or
   * wrapped rows); a drawn line wraps itself.
   */
  text(key: PrintWordKey, vars: VarsFor | undefined, opts?: TextOpts, lay: (s: string) => string[] = (s) => [s], indent = 0): void {
    const text = this.say(key, vars);
    if (!this.drawn) {
      const rows = lay(text);
      if (rows.length === 1) this.d.line(rows[0], opts); else this.d.lines(rows, opts);
    } else {
      this.drawStart(text, opts ?? {}, lay(this.english(key, vars))[0] ?? '', indent);
    }
    this.gloss(key, vars, 'start', { bold: opts?.bold });
  }

  /** A label and its value at the far side (SubTotal … 1,000.00). The value is printed once, whatever the languages. */
  pair(key: PrintWordKey, vars: VarsFor | undefined, value: string, opts?: TextOpts): void {
    this.pairLabel(this.say(key, vars), value, opts, pair(this.cols, this.english(key, vars), value));
    this.gloss(key, vars, 'start', { bold: opts?.bold });
  }

  /** A pair whose label is data, not ZapTill's words (an offer's name, a payment method ZapTill has no word for). */
  pairLabel(label: string, value: string, opts?: TextOpts, fallback?: string): void {
    if (!this.drawn) this.d.line(pair(this.cols, label, value), opts);
    else this.draw(this.primary, [{ text: label, ...this.at(0, 'start') }, { text: value, ...this.at(this.cols, 'end') }],
      opts ?? {}, fallback ?? pair(this.cols, label, value));
  }

  /** Two things on one line, one at each side (compact receipt, production header) — drawn mirrored. */
  twoUp(start: string, end: string, lay: () => string[], englishLay: () => string[], opts?: TextOpts): void {
    if (!this.drawn) { this.d.lines(lay(), opts); return; }
    this.draw(this.primary, [{ text: start, ...this.at(0, 'start') }, { text: end, ...this.at(this.cols, 'end') }],
      opts ?? {}, englishLay()[0] ?? '');
  }
}

/** Right-to-left letters (Hebrew, Arabic and their presentation forms). */
const RTL_LETTERS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/**
 * A value inside a right-to-left sentence, sealed as its own left-to-right run (Unicode LRI … PDI). Without it the
 * bidirectional algorithm reorders a value's pieces around the Arabic: "T1--5718" printed as "5718--T1", a phone number
 * "0700 000 000" as "000 000 0700" — wrong data on a receipt. A value that is itself a word in that language (the order
 * type) is left as it is.
 */
export function sealValue(value: string | number): string {
  const s = String(value);
  return !s || RTL_LETTERS.test(s) ? s : `\u2066${s}\u2069`;
}

function varsIn(vars: VarsFor | undefined, lang: PrintLanguage): PrintWordVars | undefined {
  const all = typeof vars === 'function' ? vars(lang) : vars;
  if (!all || lang.latin || lang.dir !== 'rtl') return all;
  const sealed: PrintWordVars = {};
  // A number stays a number: on its own it cannot be reordered, and the plural forms read it ("5 أصناف", not "5 صنف").
  for (const [k, v] of Object.entries(all)) sealed[k] = typeof v === 'number' ? v : sealValue(v);
  return sealed;
}
