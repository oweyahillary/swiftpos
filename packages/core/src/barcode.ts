/**
 * barcode.ts — A571: barcodes ZapTill can print, and in-store codes for products that have none.
 *
 * Owner, 2026-10-22: "we do not have barcode generation mechanism, what does it entail can we add it?"
 *
 * Pure (no DOM, no Node): the cloud assigns in-store codes with it, the web and the till draw and print labels with it.
 * One module in packages/core (@zaptill/core/barcode), used by the cloud, the web dashboard and the desktop POS (its
 * screens, and main for raw label printing).
 *
 * ── SYMBOLOGIES ──────────────────────────────────────────────────────────────────────────────────────────────────────
 *   EAN-13   13 digits, the last a GS1 mod-10 check digit (12 given: the check digit is added).
 *   EAN-8    8 digits, the same check digit (7 given: added) — A574, for short in-store numbers.
 *   UPC-A    12 digits — an EAN-13 whose first digit is 0, shown as 12 (11 given: the check digit is added).
 *   Code 128 anything else in printable ASCII (letters, odd lengths, a manufacturer's internal code); subsets B and C
 *            chosen automatically (C packs digit pairs, so a long number stays short).
 * A scanned or typed code is never refused for its format: what cannot be drawn as EAN/UPC is drawn as Code 128, and
 * what Code 128 cannot carry (a character outside ASCII 32–126) has no barcode on the label (encodeBarcode → null).
 *
 * ── IN-STORE CODES (GS1 restricted circulation) ─────────────────────────────────────────────────────────────────────
 * GS1 keeps EAN-13 prefixes 20–29 for numbers a business uses inside its own shops; no manufacturer's product ever
 * carries one. ZapTill uses ONLY prefix "20" for the codes it assigns:  20 + a 10-digit item number + the check digit,
 * e.g. 2000000000015, 2000000000022 … unique per business (the database's unique index on (business_id, barcode)).
 * Prefixes 21–29 are left alone: weighing scales print price- or weight-embedded codes there (2 + PLU + price/weight +
 * check), and a generated item code must never be read as one.
 *
 * ── BARCODE NUMBERING (A574) ────────────────────────────────────────────────────────────────────────────────────────
 * Owner, 2026-10-22: "i should also be able to set barcode start sequence, number of digits i need etc". Each business
 * chooses (business_settings 'barcode_settings', cleanBarcodeNumbering): the format (EAN-13 — the default, the codes
 * above —, EAN-8, UPC-A, or Code 128 numeric of a chosen length with or without a check digit), the prefix, and the
 * first sequence number. A code is  prefix + the sequence number (zero-padded) + the check digit;  the next one is the
 * highest sequence already used with this prefix and length (or start - 1, if higher) + 1. Existing codes are never
 * changed. A prefix outside GS1's in-store ranges is warned about, never refused (numberingWarnings).
 */
import { inEnglish, type Say } from './words/define';
import { CATALOGUE_NUMBERING_WORDS } from './words/office/catalogue/numbering';

/** A screen's words for the numbering (useWords(CATALOGUE_NUMBERING_WORDS)); English by default (the cloud, a test). */
export type NumberingSay = Say<(typeof CATALOGUE_NUMBERING_WORDS)['en']>;
const ENGLISH_NUMBERING = inEnglish(CATALOGUE_NUMBERING_WORDS);


export type Symbology = 'EAN13' | 'EAN8' | 'UPCA' | 'CODE128';

/** A Code 128 run in one subset: B carries the characters themselves, C the digit pairs. */
export interface Code128Segment { set: 'B' | 'C'; text: string }

export interface EncodedBarcode {
  symbology: Symbology;
  /** What the printer is given: EAN-13 13 digits, EAN-8 8, UPC-A 12, Code 128 the text. */
  data: string;
  /** The human-readable line under the bars. */
  text: string;
  /** One character per module, left to right: '1' a bar, '0' a space. Quiet zones NOT included. */
  modules: string;
  /** The light margin each side needs, in modules (EAN-13 11 left and 7 right, EAN-8 7 and 7, UPC-A 9 and 9, Code 128 10 and 10). */
  quietLeft: number;
  quietRight: number;
  /** Code 128 only: the symbol values (start, data, check, stop) and the subset runs (ESC/POS and ZPL need them). */
  values?: number[];
  segments?: Code128Segment[];
}

// ── GS1 check digit ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The GS1 mod-10 check digit of a digit string WITHOUT its check digit (EAN-13: 12 digits, UPC-A: 11, EAN-8: 7). */
export function gs1CheckDigit(body: string): number {
  if (!/^\d+$/.test(body)) throw new Error('A check digit needs digits only');
  let sum = 0;
  // Weights 3,1,3,1… from the RIGHTMOST digit of the body.
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

/** True for an 8, 12, 13 or 14 digit GTIN whose last digit is its correct check digit. */
export function isValidGtin(code: string): boolean {
  const c = String(code ?? '').trim();
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(c)) return false;
  return gs1CheckDigit(c.slice(0, -1)) === Number(c[c.length - 1]);
}

// ── EAN-13 / UPC-A ───────────────────────────────────────────────────────────────────────────────────────────────────

const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_R = EAN_L.map((p) => p.replace(/[01]/g, (b) => (b === '0' ? '1' : '0')));
const EAN_G = EAN_R.map((p) => p.split('').reverse().join(''));
/** Which of the left six digits use the G code, by the first digit (L = odd parity, G = even). */
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLG', 'LGLGGL', 'LGLGLG', 'LGGLGL'];

/** EAN-13 from 12 digits (the check digit is added) or 13 (the check digit must be right). */
export function encodeEan13(code: string): EncodedBarcode {
  const c = String(code ?? '').trim();
  if (!/^\d{12,13}$/.test(c)) throw new Error('EAN-13 needs 12 or 13 digits');
  const full = withCheckDigit(c, 12);
  const parity = EAN_PARITY[Number(full[0])];
  let left = '';
  for (let i = 1; i <= 6; i++) left += (parity[i - 1] === 'L' ? EAN_L : EAN_G)[Number(full[i])];
  const m = eanModules(left, rightHalf(full, 7, 12));
  return { symbology: 'EAN13', data: full, text: full, modules: m, quietLeft: 11, quietRight: 7 };
}

/** EAN-8 from 7 digits (the check digit is added) or 8 (the check digit must be right): 4 L-codes, the centre, 4 R-codes. */
export function encodeEan8(code: string): EncodedBarcode {
  const c = String(code ?? '').trim();
  if (!/^\d{7,8}$/.test(c)) throw new Error('EAN-8 needs 7 or 8 digits');
  const full = withCheckDigit(c, 7);
  let left = '';
  for (let i = 0; i < 4; i++) left += EAN_L[Number(full[i])];
  const m = eanModules(left, rightHalf(full, 4, 7));
  return { symbology: 'EAN8', data: full, text: full, modules: m, quietLeft: 7, quietRight: 7 };
}

/** The whole code: the body with its check digit added (`code` is `bodyLength` digits), or the code as given — refused
 *  when its last digit is not the right check digit. */
function withCheckDigit(code: string, bodyLength: number): string {
  if (code.length === bodyLength) return code + gs1CheckDigit(code);
  if (!isValidGtin(code)) throw new Error(`${code} has a wrong check digit (should end in ${gs1CheckDigit(code.slice(0, bodyLength))})`);
  return code;
}

/** Digits `from`…`to` (inclusive) of the code in the right-hand R-codes. */
function rightHalf(full: string, from: number, to: number): string {
  let m = '';
  for (let i = from; i <= to; i++) m += EAN_R[Number(full[i])];
  return m;
}

/** An EAN symbol: the start guard, the left half, the centre guard, the right half, the end guard. */
const eanModules = (left: string, right: string): string => '101' + left + '01010' + right + '101';

/** UPC-A from 11 digits (the check digit is added) or 12: the bars of the EAN-13 "0" + the code, shown as 12 digits. */
export function encodeUpcA(code: string): EncodedBarcode {
  const c = String(code ?? '').trim();
  if (!/^\d{11,12}$/.test(c)) throw new Error('UPC-A needs 11 or 12 digits');
  const ean = encodeEan13('0' + c);
  return { ...ean, symbology: 'UPCA', data: ean.data.slice(1), text: ean.data.slice(1), quietLeft: 9, quietRight: 9 };
}

// ── Code 128 ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Bar/space widths of each symbol value 0–106 (ISO/IEC 15417 table 1); 106 is the stop (with its final bar). */
export const CODE128_WIDTHS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const C128 = { CODE_C: 99, CODE_B: 100, START_B: 104, START_C: 105, STOP: 106 } as const;

const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9';
const digitRun = (s: string, i: number): number => { let n = 0; while (isDigit(s[i + n])) n++; return n; };

/** True when Code 128 (subsets B/C) can carry the text: printable ASCII 32–126, 1–80 characters. */
export function code128Can(text: string): boolean {
  return typeof text === 'string' && text.length > 0 && text.length <= 80 && /^[\x20-\x7e]+$/.test(text);
}

/** The subset runs, ISO/IEC 15417 Annex E style: C for 4+ leading digits (or exactly 2), for 6+ digits inside the text
 *  and 4+ at its end; an odd run gives its FIRST digit to B (mid-text) or its LAST to B (at the start). */
export function code128Segments(text: string): Code128Segment[] {
  if (!code128Can(text)) throw new Error('Code 128 here carries printable ASCII only (1–80 characters)');
  const segs: Code128Segment[] = [];
  const push = (set: 'B' | 'C', s: string) => {
    if (!s) return;
    const last = segs[segs.length - 1];
    if (last && last.set === set) last.text += s; else segs.push({ set, text: s });
  };
  let i = 0;
  const lead = digitRun(text, 0);
  if (lead === text.length && lead === 2) { push('C', text); return segs; }
  if (lead >= 4) {
    const even = lead - (lead % 2);
    push('C', text.slice(0, even));
    i = even;
  }
  while (i < text.length) {
    const run = digitRun(text, i);
    const atEnd = i + run === text.length;
    if (run >= 6 || (atEnd && run >= 4)) {
      if (run % 2 === 1) { push('B', text[i]); i++; }
      const even = run - (run % 2);
      push('C', text.slice(i, i + even));
      i += even;
      continue;
    }
    push('B', text[i]);
    i++;
  }
  return segs;
}

/** Code 128 of printable ASCII text, subsets B and C chosen automatically. */
export function encodeCode128(text: string): EncodedBarcode {
  const segments = code128Segments(text);
  const values: number[] = [];
  segments.forEach((seg, k) => {
    if (k === 0) values.push(seg.set === 'C' ? C128.START_C : C128.START_B);
    else values.push(seg.set === 'C' ? C128.CODE_C : C128.CODE_B);
    if (seg.set === 'C') for (let j = 0; j < seg.text.length; j += 2) values.push(Number(seg.text.slice(j, j + 2)));
    else for (const ch of seg.text) values.push(ch.charCodeAt(0) - 32);
  });
  let sum = values[0];
  for (let j = 1; j < values.length; j++) sum += values[j] * j;
  values.push(sum % 103, C128.STOP);
  let modules = '';
  for (const v of values) {
    const w = CODE128_WIDTHS[v];
    for (let j = 0; j < w.length; j++) modules += (j % 2 === 0 ? '1' : '0').repeat(Number(w[j]));
  }
  return { symbology: 'CODE128', data: text, text, modules, quietLeft: 10, quietRight: 10, values, segments };
}

// ── Choosing ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The symbology a stored code prints in: a valid EAN-13 as EAN-13, a valid UPC-A as UPC-A, a valid EAN-8 as EAN-8 (A574),
 *  anything else Code 128 — a code that cannot be drawn as EAN / UPC always falls back to Code 128. */
export function symbologyFor(code: string): Symbology | null {
  const c = String(code ?? '').trim();
  if (!c) return null;
  if (/^\d{13}$/.test(c) && isValidGtin(c)) return 'EAN13';
  if (/^\d{12}$/.test(c) && isValidGtin(c)) return 'UPCA';
  if (/^\d{8}$/.test(c) && isValidGtin(c)) return 'EAN8';
  return code128Can(c) ? 'CODE128' : null;
}

/** The bars for a product's stored barcode, whatever its format — null when it cannot be drawn. */
export function encodeBarcode(code: string | null | undefined): EncodedBarcode | null {
  const c = String(code ?? '').trim();
  const s = symbologyFor(c);
  if (s === 'EAN13') return encodeEan13(c);
  if (s === 'UPCA') return encodeUpcA(c);
  if (s === 'EAN8') return encodeEan8(c);
  if (s === 'CODE128') return encodeCode128(c);
  return null;
}

// ── In-store codes ───────────────────────────────────────────────────────────────────────────────────────────────────

/** The prefix of every code ZapTill assigns (GS1 restricted circulation; 21–29 stay free for scale codes). */
export const IN_STORE_PREFIX = '20';
/** The largest item number a 10-digit field holds. */
export const IN_STORE_MAX = 9_999_999_999;

/** The in-store EAN-13 for item number n (1 … 9 999 999 999): "20" + n in 10 digits + the check digit. */
export function inStoreEan13(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > IN_STORE_MAX) throw new Error('An in-store item number is 1 to 9 999 999 999');
  const body = IN_STORE_PREFIX + String(n).padStart(10, '0');
  return body + gs1CheckDigit(body);
}

/** The item number of a code ZapTill assigned (prefix 20, valid check digit), else null. */
export function inStoreNumber(code: string | null | undefined): number | null {
  const c = String(code ?? '').trim();
  if (!/^20\d{11}$/.test(c) || !isValidGtin(c)) return null;
  const n = Number(c.slice(2, 12));
  return n >= 1 ? n : null;
}

/** True for a code ZapTill assigned. */
export function isInStoreCode(code: string | null | undefined): boolean {
  return inStoreNumber(code) !== null;
}

/** The next `count` in-store codes after the highest one already used (`taken`: every barcode the business has). */
export function nextInStoreCodes(taken: Iterable<string | null | undefined>, count: number, after = 0): string[] {
  const { used, top } = scanTaken(taken, Math.max(0, Math.floor(after)), inStoreNumber);
  const out: string[] = [];
  let n = top;
  while (out.length < count) {
    n++;
    const code = inStoreEan13(n);
    if (!used.has(code)) out.push(code);
  }
  return out;
}

/** Every code already taken (trimmed, blanks left out), and the highest of their numbers by `numberOf` — at least
 *  `floor`. What the next free codes count up from. */
function scanTaken(taken: Iterable<string | null | undefined>, floor: number,
  numberOf: (code: string) => number | null): { used: Set<string>; top: number } {
  const used = new Set<string>();
  let top = floor;
  for (const t of taken) {
    const c = String(t ?? '').trim();
    if (!c) continue;
    used.add(c);
    const n = numberOf(c);
    if (n !== null && n > top) top = n;
  }
  return { used, top };
}

/** A product "has no barcode" when the field is empty or only spaces. */
export function lacksBarcode(code: string | null | undefined): boolean {
  return String(code ?? '').trim() === '';
}

// ── Barcode numbering (A574) ─────────────────────────────────────────────────────────────────────────────────────────

/** The formats a business can number its own codes in. CODE128N: digits only, printed as Code 128, a chosen length. */
export type NumberingFormat = 'EAN13' | 'EAN8' | 'UPCA' | 'CODE128N';
export const NUMBERING_FORMATS: readonly NumberingFormat[] = ['EAN13', 'EAN8', 'UPCA', 'CODE128N'];

export interface BarcodeNumbering {
  format: NumberingFormat;
  /** Digits every code starts with ('' allowed). */
  prefix: string;
  /** The first sequence number (1 or more). */
  start: number;
  /** The whole code's digits, the check digit included: EAN-13 13, EAN-8 8, UPC-A 12; Code 128 numeric 4–20. */
  length: number;
  /** A GS1 mod-10 check digit at the end — always for EAN / UPC; a choice for Code 128 numeric. */
  checkDigit: boolean;
}

/** The business setting the numbering is kept under (business_settings). */
export const BARCODE_SETTINGS_KEY = 'barcode_settings';
export const CODE128N_MIN_LENGTH = 4;
export const CODE128N_MAX_LENGTH = 20;
const FIXED_LENGTH: Readonly<Record<Exclude<NumberingFormat, 'CODE128N'>, number>> = { EAN13: 13, EAN8: 8, UPCA: 12 };

/** Today's behaviour (A571): EAN-13, prefix 20, from 1 — 2000000000015, 2000000000022 … */
export const DEFAULT_BARCODE_NUMBERING: BarcodeNumbering = { format: 'EAN13', prefix: IN_STORE_PREFIX, start: 1, length: 13, checkDigit: true };

/** How many digits the sequence number has (the length less the prefix and the check digit). */
export function sequenceDigits(s: BarcodeNumbering): number {
  return s.length - s.prefix.length - (s.checkDigit ? 1 : 0);
}

/** The highest sequence number the range holds (never beyond what a JavaScript number counts exactly). */
export function maxSequence(s: BarcodeNumbering): number {
  const d = sequenceDigits(s);
  return d >= 16 ? Number.MAX_SAFE_INTEGER : Math.min(Number.MAX_SAFE_INTEGER, 10 ** d - 1);
}

/** Whatever was stored or sent, as numbering every generator can use: the length fixed by the format (Code 128 numeric
 *  4–20), the prefix digits only and short enough to leave one sequence digit, the start 1 … the range's top. */
export function cleanBarcodeNumbering(raw: unknown): BarcodeNumbering {
  let r: any = raw;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { r = null; } }
  if (!r || typeof r !== 'object') r = {};
  const d = DEFAULT_BARCODE_NUMBERING;
  const format: NumberingFormat = (NUMBERING_FORMATS as readonly string[]).includes(r.format) ? r.format : d.format;
  const lenRaw = Math.floor(Number(r.length));
  const length = format !== 'CODE128N' ? FIXED_LENGTH[format]
    : Number.isFinite(lenRaw) ? Math.min(CODE128N_MAX_LENGTH, Math.max(CODE128N_MIN_LENGTH, lenRaw)) : 12;
  const checkDigit = format !== 'CODE128N' ? true : r.checkDigit === true;
  const prefixRaw = typeof r.prefix === 'string' || typeof r.prefix === 'number' ? String(r.prefix) : d.prefix;
  const prefix = prefixRaw.replace(/\D/g, '').slice(0, Math.max(0, length - (checkDigit ? 1 : 0) - 1));
  const s: BarcodeNumbering = { format, prefix, start: 1, length, checkDigit };
  const startRaw = Math.floor(Number(r.start));
  s.start = Number.isFinite(startRaw) ? Math.min(maxSequence(s), Math.max(1, startRaw)) : 1;
  return s;
}

/** The code for sequence number n: prefix + n zero-padded + the check digit (when the format has one). */
export function numberedCode(s: BarcodeNumbering, n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > maxSequence(s)) throw new Error(`A sequence number here is 1 to ${maxSequence(s)}`);
  const body = s.prefix + String(n).padStart(sequenceDigits(s), '0');
  return s.checkDigit ? body + gs1CheckDigit(body) : body;
}

/** The sequence number of a code made by this numbering (its length, prefix and check digit), else null. */
export function sequenceOf(s: BarcodeNumbering, code: string | null | undefined): number | null {
  const c = String(code ?? '').trim();
  if (c.length !== s.length || !/^\d+$/.test(c) || !c.startsWith(s.prefix)) return null;
  const body = s.checkDigit ? c.slice(0, -1) : c;
  if (s.checkDigit && gs1CheckDigit(body) !== Number(c[c.length - 1])) return null;
  const n = Number(body.slice(s.prefix.length));
  return Number.isSafeInteger(n) && n >= 1 && n <= maxSequence(s) ? n : null;
}

/** True for a code ZapTill generated: by this numbering, or an A571 in-store EAN-13. */
export function isGeneratedCode(code: string | null | undefined, s: BarcodeNumbering = DEFAULT_BARCODE_NUMBERING): boolean {
  return sequenceOf(s, code) !== null || isInStoreCode(code);
}

export interface NumberedCodes {
  codes: string[];
  /** How many codes are left after the highest one used (before these). */
  remaining: number;
  /** Fewer codes than asked: the range is used up. */
  exhausted: boolean;
}

/** The next `count` codes: after max(start − 1, the highest sequence already used with this prefix and length) — so the
 *  first code is the start number; a code in `taken` (any barcode the business has) is skipped. Never past the top. */
export function nextNumberedCodes(s: BarcodeNumbering, taken: Iterable<string | null | undefined>, count: number): NumberedCodes {
  const max = maxSequence(s);
  const { used, top } = scanTaken(taken, Math.max(0, s.start - 1), (c) => sequenceOf(s, c));
  const codes: string[] = [];
  let n = top;
  while (codes.length < count && n < max) {
    n++;
    const code = numberedCode(s, n);
    if (!used.has(code)) codes.push(code);
  }
  return { codes, remaining: Math.max(0, max - top), exhausted: codes.length < count };
}

/** The message when a range cannot give the codes asked for. */
export function rangeFullMessage(remaining: number, wanted: number): string {
  return remaining === 0
    ? 'The barcode numbering range is used up: no new codes are left. Change the prefix or the number of digits in Barcode numbering.'
    : `Only ${remaining} new code${remaining === 1 ? ' is' : 's are'} left in the barcode numbering range, and ${wanted} item${wanted === 1 ? ' needs' : 's need'} one. Change the prefix or the number of digits in Barcode numbering.`;
}

/** The warning when generated codes would fall among weighing-scale codes (A577's scaleBarcode.ts reads EAN-13s
 *  starting 21–29, and UPC-A number system 2, as a weighed item with its price or weight inside). */
export const SCALE_CLASH_WARNING = ENGLISH_NUMBERING('warnScale');

/** True when codes made by this numbering print as EAN-13 starting 21–29 or UPC-A starting 2 — the scales' ranges. A
 *  one-digit prefix "2" counts: its codes run through 20–29. */
export function clashesWithScaleCodes(s: BarcodeNumbering): boolean {
  const asEan13 = s.format === 'EAN13' || (s.format === 'CODE128N' && s.checkDigit && s.length === 13);
  const asUpcA = s.format === 'UPCA' || (s.format === 'CODE128N' && s.checkDigit && s.length === 12);
  if (asEan13) return s.prefix[0] === '2' && (s.prefix.length < 2 || s.prefix[1] !== '0');
  if (asUpcA) return s.prefix[0] === '2';
  return false;
}

/** Plain warnings about a numbering — never a refusal. */
export function numberingWarnings(s: BarcodeNumbering, say: NumberingSay = ENGLISH_NUMBERING): string[] {
  const w: string[] = [];
  if ((s.format === 'EAN13' || s.format === 'EAN8') && s.prefix[0] !== '2') w.push(say('warnGs1', { prefix: s.prefix }));
  if (s.format === 'UPCA' && s.prefix[0] !== '2' && s.prefix[0] !== '4') w.push(say('warnUpc', { prefix: s.prefix }));
  if (clashesWithScaleCodes(s)) w.push(say('warnScale'));
  if (s.format === 'CODE128N' && s.checkDigit && (s.length === 13 || s.length === 12 || s.length === 8)) {
    w.push(say('warnPrintsAs', { n: s.length, symbology: s.length === 13 ? 'EAN-13' : s.length === 12 ? 'UPC-A' : 'EAN-8' }));
  }
  if (maxSequence(s) < 1000) w.push(say('warnSmall', { n: maxSequence(s) }));
  return w;
}

/** "13 digits: prefix 20 (2) + item number (10) + check digit (1)" — in the screen's words. */
export function describeNumbering(s: BarcodeNumbering, say: NumberingSay = ENGLISH_NUMBERING): string {
  const parts = [say('prefix', { prefix: s.prefix || say('noPrefix'), n: s.prefix.length }), say('itemNumber', { n: sequenceDigits(s) })];
  if (s.checkDigit) parts.push(say('checkDigit'));
  return say('digits', { n: s.length, parts: parts.join(' + ') });
}

export interface NumberingPreview { next: string[]; remaining: number; exhausted: boolean; warnings: string[]; describe: string }

/** What the settings screens show: the next three codes, how many are left, the warnings. */
export function numberingPreview(s: BarcodeNumbering, taken: Iterable<string | null | undefined>, say: NumberingSay = ENGLISH_NUMBERING): NumberingPreview {
  const r = nextNumberedCodes(s, taken, 3);
  return { next: r.codes, remaining: r.remaining, exhausted: r.remaining === 0, warnings: numberingWarnings(s, say), describe: describeNumbering(s, say) };
}
