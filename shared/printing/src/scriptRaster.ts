/**
 * scriptRaster — lines the printer's own font cannot print, drawn as images (docs/SCOPE-MULTILINGUAL.md §5.3).
 *
 * A thermal printer's character set has no Arabic: its letters join and run right to left, and the code page has none of
 * them. So an Arabic line is DRAWN — by the platform's own text engine (a canvas: Chromium on the desktop and the web,
 * the WebView on the Android Shop POS), which shapes and orders Arabic properly with the fonts Windows and Android
 * already carry — then thresholded to 1-bit and sent with GS v 0 like the receipt logo (raster.ts).
 *
 *   web POS / Android:  rasterizeScriptsSync(doc)        — the page's own canvas, synchronous
 *   desktop:            the main process has no canvas; it runs SCRIPT_RASTER_SOURCE in a hidden window
 *                       (apps/desktop/src/main/print/scriptRasterWindow.ts) and hands the results to withScriptRasters.
 *
 * drawScriptLines must stay SELF-CONTAINED — no import, no constant from outside its body: the desktop sends its source
 * text to another process (tests/i18n-printouts.test.mjs runs the source on its own to hold that).
 */

import type { Document, ScriptBlock, Block, Size, Align } from './document';
import { bytesPerRow } from './raster';

/** What one drawn line needs — a ScriptBlock without its English twin. Plain data: it crosses to another process. */
export interface ScriptRequest {
  parts: { text: string; x: number; anchor: Align }[];
  dir: 'ltr' | 'rtl';
  lang: string;
  size: Size;
  bold: boolean;
  widthDots: number;
}

/** One drawn line: 1-bit rows, MSB first, each row padded to a whole byte (raster.ts MonoRaster), bytes as plain numbers. */
export interface ScriptResult { width: number; height: number; bytes: number[] }

/**
 * Draws each request on a canvas and returns its 1-bit raster. A line with one part that is wider than the paper wraps
 * at spaces into as many rows as it needs; parts of a multi-part line are drawn where they are placed.
 *
 * `doc` is the page's `document` (a canvas factory). SELF-CONTAINED — see the file header.
 */
export function drawScriptLines(requests: ScriptRequest[], doc?: any): ScriptResult[] {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d) throw new Error('no canvas to draw on');
  // Font A is 24 dots tall; these sizes read the same on paper. 'tall' and 'large' are the printer's double height.
  const PX = { normal: 26, wide: 26, tall: 44, large: 48 } as Record<string, number>;
  const FONTS = '"Segoe UI", Tahoma, Arial, "Noto Naskh Arabic", "Noto Sans Arabic", "Droid Arabic Naskh", sans-serif';
  const THRESHOLD = 150;   // a little above half: thin Arabic strokes, anti-aliased, still print
  const out: ScriptResult[] = [];
  for (const req of requests) {
    const width = Math.max(8, Math.min(576, Math.round(req.widthDots)));
    const px = PX[req.size] || PX.normal;
    const lineH = Math.ceil(px * 1.45);
    const font = (req.bold ? 'bold ' : '') + px + 'px ' + FONTS;
    // A part with no right-to-left letter in it (an amount, a product's English name, the owner's "BUY GOODS:") is drawn
    // left to right: in a right-to-left line its trailing ":" or ")" would otherwise jump to the wrong end.
    const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
    const dirOf = (text: string) => (RTL.test(text) ? req.dir : 'ltr');
    const probe = d.createElement('canvas').getContext('2d');
    probe.font = font;
    probe.direction = req.dir;
    // Rows of parts: a lone part wider than the paper wraps at spaces; anything else stays one row.
    const rows: { text: string; x: number; anchor: string }[][] = [];
    if (req.parts.length === 1 && probe.measureText(req.parts[0].text).width > width - 4) {
      const p = req.parts[0];
      let line = '';
      for (const word of p.text.split(/\s+/)) {
        const next = line ? line + ' ' + word : word;
        if (line && probe.measureText(next).width > width - 4) { rows.push([{ text: line, x: p.x, anchor: p.anchor }]); line = word; }
        else line = next;
      }
      if (line) rows.push([{ text: line, x: p.x, anchor: p.anchor }]);
    } else {
      rows.push(req.parts.map((p) => ({ text: p.text, x: p.x, anchor: p.anchor })));
    }
    const height = Math.max(1, rows.length) * lineH;
    const canvas = d.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#000';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    rows.forEach((row, r) => {
      for (const p of row) {
        ctx.direction = dirOf(p.text);
        ctx.textAlign = p.anchor === 'center' ? 'center' : p.anchor === 'right' ? 'right' : 'left';
        // 2 dots in from either edge, so a glyph's tail is never cut by the paper's margin.
        const x = Math.max(2, Math.min(width - 2, p.x * width));
        ctx.fillText(p.text, x, r * lineH + lineH / 2);
      }
    });
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const rowBytes = Math.ceil(width / 8);
    const bytes: number[] = new Array(rowBytes * height).fill(0);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const a = rgba[i + 3] / 255;
        const lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
        if (lum < THRESHOLD) bytes[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    out.push({ width, height, bytes });
  }
  return out;
}

/** The drawing function as source text — for a process with no canvas of its own to run where there is one. */
export const SCRIPT_RASTER_SOURCE: string = drawScriptLines.toString();

/** Does this document have lines to draw? English-only and Kiswahili printouts never do. */
export function hasScriptBlocks(doc: Document): boolean {
  return doc.blocks.some((b) => b.kind === 'script');
}

/** The document's drawn lines, in order, as plain requests (what crosses to the drawing process). */
export function scriptRequests(doc: Document): ScriptRequest[] {
  return doc.blocks.filter((b): b is ScriptBlock => b.kind === 'script').map((b) => ({
    parts: b.parts.map((p) => ({ text: p.text, x: p.x, anchor: p.anchor })),
    dir: b.dir, lang: b.lang, size: b.size, bold: b.bold, widthDots: b.widthDots,
  }));
}

/**
 * The document with each drawn line replaced by its image, in order. Throws when the results do not match the requests
 * (count, or a raster whose bytes do not fit its size) — the caller then prints the printout in English: a wrong raster
 * length desyncs the printer and garbles everything after it (escpos.ts).
 */
export function withScriptRasters(doc: Document, results: ScriptResult[]): Document {
  const count = doc.blocks.filter((b) => b.kind === 'script').length;
  if (!Array.isArray(results) || results.length !== count) throw new Error(`drew ${results?.length ?? 0} of ${count} lines`);
  let i = 0;
  const blocks: Block[] = doc.blocks.map((b) => {
    if (b.kind !== 'script') return b;
    const r = results[i++];
    if (!r || !(r.width > 0) || !(r.height > 0) || !Array.isArray(r.bytes) || r.bytes.length !== bytesPerRow(r.width) * r.height) {
      throw new Error(`line ${i} drew a malformed image`);
    }
    return { kind: 'image', raster: { width: r.width, height: r.height, bytes: Uint8Array.from(r.bytes) }, align: 'left' };
  });
  return { ...doc, blocks };
}

/** Web POS / Android: draw every line on this page's canvas, now. Throws if it cannot (the caller prints English). */
export function rasterizeScriptsSync(doc: Document, draw: (reqs: ScriptRequest[]) => ScriptResult[] = (reqs) => drawScriptLines(reqs)): Document {
  if (!hasScriptBlocks(doc)) return doc;
  return withScriptRasters(doc, draw(scriptRequests(doc)));
}
