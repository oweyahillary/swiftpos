/**
 * document — the intermediate form every ticket passes through.
 *
 * The renderer produces a Document. Two serialisers consume it: one emits
 * ESC/POS bytes for the printer, one emits plain text for the settings-screen
 * preview. They are the ONLY two consumers, and neither knows anything about
 * orders or menus.
 *
 * This indirection exists for one reason: yesterday's setup screen previewed
 * something other than what came out of the printer, so tuning the layout meant
 * printing a test, walking to the machine, reading it, and going back. With a
 * single Document behind both, a preview that looks right IS right — there is
 * no second layout engine to disagree with the first.
 */

import type { MonoRaster } from './raster';

export type Align = 'left' | 'center' | 'right';

/** Maps to the printer's character-size register. 'large' is double both ways. */
export type Size = 'normal' | 'tall' | 'wide' | 'large';

export interface TextBlock {
  kind: 'text';
  text: string;
  align: Align;
  size: Size;
  bold: boolean;
}

/** A310: a 1-bit bitmap, already thresholded (see raster.ts). Only the receipt
 *  renderer emits one — a logo on a kitchen ticket is paper for nothing. */
export interface ImageBlock { kind: 'image'; raster: MonoRaster; align: Align }
export interface FeedBlock { kind: 'feed'; lines: number }
/** A540: a thin gap — a feed of `dots` printer dots (ESC J), far less than a whole line (8 dots ≈ 1 mm at 203 dpi). */
export interface GapBlock { kind: 'gap'; dots: number }
export interface CutBlock { kind: 'cut' }
export interface DrawerBlock { kind: 'drawer' }

/**
 * Multilingual (docs/SCOPE-MULTILINGUAL.md §5.3): one piece of a line drawn as an image — at `x` (0 = the paper's left
 * edge, 1 = its right edge), held there by its `anchor` side.
 */
export interface ScriptPart { text: string; x: number; anchor: Align }

/**
 * Multilingual: a line the printer's own font cannot print (Arabic — joined letters, right to left), drawn as an image
 * across the paper before it is sent (scriptRaster.ts turns each into an ImageBlock). A part that does not fit wraps,
 * when the line has only one. `fallback` is the line in English, as the printer prints text: what goes out if nothing
 * drew it (escpos.ts), so a ticket is never lost to a missing font — it prints in English instead.
 */
export interface ScriptBlock {
  kind: 'script';
  parts: ScriptPart[];
  dir: 'ltr' | 'rtl';
  lang: string;
  size: Size;
  bold: boolean;
  /** The paper's printable width in dots (576 on 80 mm, 384 on 58 mm). */
  widthDots: number;
  /** The line in English as printer text — or null for a line that only repeats one above it in another language (the
   *  second language under the English one, "both"): undrawn, it prints nothing. */
  fallback: string | null;
  fallbackAlign: Align;
}

export type Block = TextBlock | ImageBlock | FeedBlock | GapBlock | CutBlock | DrawerBlock | ScriptBlock;

export interface Document {
  /** Character columns this document was laid out for. A serialiser must not
   *  re-flow it; if the width is wrong the fix is to render again. */
  columns: number;
  blocks: Block[];
  /** A530: line spacing for normal-size text, in dots (ESC 3 n). Absent = the printer's default (ESC 2, 1/6"), which is
   *  what every document printed before A530 and what kitchen, dispatch and the Z-report still use. */
  lineSpacing?: number;
  /** A530: lines fed before the cut WHEN the job cuts — overrides the caller's feedBeforeCut (GS V 66 0 already feeds
   *  the last line to the blade). Absent = the caller's. A tear-off job (no cut) always feeds the caller's. */
  cutFeed?: number;
  /** A543: the printer font for the whole document (ESC M n). Absent = Font A, the printer's default after ESC @ — and
   *  no ESC M byte is sent, so a receipt, a dispatch ticket and the Z-report are byte-identical to before. 'B' (the
   *  kitchen ticket's standard) starts with ESC M 1 and resets ESC M 0 at the end. `columns` already counts in it. */
  font?: 'B';
}

export class DocBuilder {
  private blocks: Block[] = [];
  private spacing?: number;
  private cutFeedLines?: number;
  private useFontB = false;

  constructor(readonly columns: number) {}

  /** Pre-formatted lines from layout.ts go through here unchanged. */
  line(text: string, opts: Partial<Omit<TextBlock, 'kind' | 'text'>> = {}): this {
    this.blocks.push({
      kind: 'text',
      text,
      align: opts.align ?? 'left',
      size: opts.size ?? 'normal',
      bold: opts.bold ?? false,
    });
    return this;
  }

  lines(texts: string[], opts: Partial<Omit<TextBlock, 'kind' | 'text'>> = {}): this {
    for (const t of texts) this.line(t, opts);
    return this;
  }

  blank(n = 1): this {
    for (let i = 0; i < n; i++) this.line('');
    return this;
  }

  /** Multilingual: a line drawn as an image (ScriptBlock). */
  script(block: Omit<ScriptBlock, 'kind'>): this {
    this.blocks.push({ kind: 'script', ...block });
    return this;
  }

  image(raster: MonoRaster, align: Align = 'center'): this {
    this.blocks.push({ kind: 'image', raster, align });
    return this;
  }

  feed(lines: number): this {
    this.blocks.push({ kind: 'feed', lines });
    return this;
  }

  /** A540: a thin gap of `dots` printer dots between two lines. */
  gap(dots: number): this {
    this.blocks.push({ kind: 'gap', dots });
    return this;
  }

  cut(): this {
    this.blocks.push({ kind: 'cut' });
    return this;
  }

  drawer(): this {
    this.blocks.push({ kind: 'drawer' });
    return this;
  }

  /** Blocks emitted so far. Lets a caller tell whether a section printed
   *  anything without inspecting the blocks themselves. */
  get length(): number {
    return this.blocks.length;
  }

  /** A530: normal-size lines at `dots` apart (see Document.lineSpacing). */
  lineSpacing(dots: number): this {
    this.spacing = dots;
    return this;
  }

  /** A530: feed only `lines` before a cut (see Document.cutFeed). */
  cutFeed(lines: number): this {
    this.cutFeedLines = lines;
    return this;
  }

  /** A543: the whole document in the printer's Font B (see Document.font). The caller lays it out at
   *  columnsFor(width, 'B') — this does not re-flow anything. */
  fontB(): this {
    this.useFontB = true;
    return this;
  }

  build(): Document {
    const doc: Document = { columns: this.columns, blocks: this.blocks };
    if (this.spacing !== undefined) doc.lineSpacing = this.spacing;
    if (this.cutFeedLines !== undefined) doc.cutFeed = this.cutFeedLines;
    if (this.useFontB) doc.font = 'B';
    return doc;
  }
}
