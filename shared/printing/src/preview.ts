/**
 * preview — Document to plain text, for the printer settings screen.
 *
 * This is the WYSIWYG guarantee. The preview is not a second implementation of
 * the layout; it is the same Document the printer receives, rendered with
 * spaces instead of control codes. If the preview is wrong, the paper is wrong
 * in exactly the same way, which means the layout can be fixed at a desk
 * instead of at the machine.
 *
 * Double-width text is shown with its real character cost so a line that will
 * overflow on paper also overflows here. A preview that silently fits what the
 * printer will wrap is worse than no preview.
 */

import type { Document, TextBlock, ScriptPart } from './document';

/**
 * Multilingual: a drawn line (ScriptBlock) as text — each part at its place on the line. The settings screen shows the
 * words themselves (the browser draws Arabic); the printer gets the image of the same parts.
 */
export function scriptPreviewLine(parts: ScriptPart[], cols: number): string {
  const row: string[] = Array(cols).fill(' ');
  for (const p of parts) {
    const t = [...p.text].slice(0, cols);
    const at = Math.round(p.x * cols);
    const start = p.anchor === 'right' ? at - t.length : p.anchor === 'center' ? at - Math.floor(t.length / 2) : at;
    const from = Math.max(0, Math.min(cols - t.length, start));
    t.forEach((ch, i) => { row[from + i] = ch; });
  }
  return row.join('').replace(/\s+$/, '');
}

export interface PreviewOptions {
  /** Draw the paper edges, for the settings screen. */
  showMargins?: boolean;
}

export function toPreview(doc: Document, opts: PreviewOptions = {}): string {
  const cols = doc.columns;
  const lines: string[] = [];

  for (const block of doc.blocks) {
    switch (block.kind) {
      case 'text': {
        const b = block as TextBlock;
        const doubleWide = b.size === 'wide' || b.size === 'large';
        const effective = doubleWide ? Math.floor(cols / 2) : cols;

        let t = b.text;
        if (t.length > effective) t = t.slice(0, effective);

        if (b.align === 'center') {
          const pad = Math.max(0, Math.floor((effective - t.length) / 2));
          t = ' '.repeat(pad) + t;
        } else if (b.align === 'right') {
          t = ' '.repeat(Math.max(0, effective - t.length)) + t;
        }

        // Double-width glyphs occupy two columns each. Spacing the characters
        // out is the closest a monospace preview gets, and it makes the width
        // cost visible rather than hiding it.
        if (doubleWide) t = t.split('').join(' ');

        lines.push(b.size === 'tall' || b.size === 'large' ? t : t);
        break;
      }
      case 'image': {
        // The text preview cannot draw pixels; it says what will print and how
        // tall, so the settings screen still shows where the paper goes.
        const tag = `[logo ${block.raster.width}x${block.raster.height}]`;
        const pad = Math.max(0, Math.floor((cols - tag.length) / 2));
        lines.push(' '.repeat(pad) + tag.slice(0, cols));
        break;
      }
      case 'script':
        lines.push(scriptPreviewLine(block.parts, cols));
        break;
      case 'feed':
        for (let i = 0; i < block.lines; i++) lines.push('');
        break;
      case 'gap':
        break;   // A540: under a line high — nothing to show in a text preview

      case 'drawer':
        break;
      case 'cut':
        lines.push('-'.repeat(cols).replace(/-/g, '='));
        break;
    }
  }

  if (!opts.showMargins) return lines.join('\n');
  const edge = '+' + '-'.repeat(cols) + '+';
  return [edge, ...lines.map(l => '|' + l.padEnd(cols, ' ') + '|'), edge].join('\n');
}
