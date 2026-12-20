// Draws the sample printouts in Arabic through the desktop's own path and saves each as a PNG (docs/multilingual/).
//   cd apps/desktop && node_modules/.bin/electron ../../docs/multilingual/draw-sample-printouts.cjs "<output folder>"
// Needs packages/core and shared/printing built. The pictures show printer text in a monospace stand-in; the drawn
// (Arabic) lines are the exact pixels the printer receives.
// Draws sample printouts through the desktop's own path (SCRIPT_RASTER_SOURCE in a hidden sandboxed window), then
// paints the whole paper (printer text in a 12x24 monospace, images bit for bit) to a PNG per case.
const { app, BrowserWindow } = require('electron');
const path = require('path'); const fs = require('fs');
const { createRequire } = require('module');
const dreq = createRequire('C:/swiftpos/pos-i18n/apps/desktop/package.json');
const P = dreq('@swiftpos/printing');
const { printoutLanguages } = dreq('@zaptill/core/printoutLanguages');
const { CATALOGUES } = dreq('@zaptill/core/messages/all');
const OUT = process.argv[process.argv.length - 1];
const CASES = [
  ['receipt-ar-80', 'receipt', { receipt: 'second', kitchen: 'en', dispatch: 'en' }, 80],
  ['receipt-both-80', 'receipt', { receipt: 'both', kitchen: 'en', dispatch: 'en' }, 80],
  ['kitchen-ar-80', 'kitchen', { receipt: 'en', kitchen: 'second', dispatch: 'en' }, 80],
  ['receipt-ar-58', 'receipt', { receipt: 'second', kitchen: 'en', dispatch: 'en' }, 58],
];
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><meta charset="utf-8">'));
  for (const [name, kind, modes, mm] of CASES) {
    const langs = printoutLanguages(modes, 'ar', CATALOGUES);
    const station = kind === 'receipt' ? P.receiptPreset('r', 'POS', mm) : P.kitchenPreset(P.SAMPLE_KITCHEN, 'Kitchen', mm);
    let doc = P.renderTicket({ order: P.sampleOrder, business: P.sampleBusiness, station, languages: langs });
    const t0 = Date.now();
    const results = await win.webContents.executeJavaScript(`(${P.SCRIPT_RASTER_SOURCE})(${JSON.stringify(P.scriptRequests(doc))})`);
    const ms = Date.now() - t0;
    doc = P.withScriptRasters(doc, results);
    const bytes = P.toEscPos(doc, { cut: true });
    const blocks = doc.blocks.map((b) => b.kind === 'image' ? { kind: 'image', w: b.raster.width, h: b.raster.height, bytes: Array.from(b.raster.bytes), align: b.align }
      : b.kind === 'text' ? { kind: 'text', text: b.text, align: b.align, size: b.size, bold: b.bold } : b.kind === 'gap' ? { kind: 'gap', dots: b.dots } : { kind: b.kind });
    const dots = mm === 80 ? 576 : 384;
    const png = await win.webContents.executeJavaScript(`(${paint.toString()})(${JSON.stringify(blocks)}, ${dots})`);
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    console.log(`${name}: ${results.length} lines drawn in ${ms} ms, ${bytes.length} bytes to the printer`);
  }
  app.quit();
});
function paint(blocks, dots) {
  const rows = []; let y = 0;
  const lineH = 30;
  for (const b of blocks) {
    if (b.kind === 'text') { const h = (b.size === 'tall' || b.size === 'large') ? 48 : lineH; rows.push({ b, y, h }); y += h; }
    else if (b.kind === 'image') { rows.push({ b, y, h: b.h }); y += b.h; }
    else if (b.kind === 'gap') y += b.dots;
    else if (b.kind === 'cut') { rows.push({ b, y, h: 10 }); y += 10; }
  }
  const c = document.createElement('canvas'); c.width = dots + 40; c.height = y + 40;
  const x = c.getContext('2d'); x.fillStyle = '#ddd'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.fillRect(20, 20, dots, y);
  for (const { b, y: top, h } of rows) {
    if (b.kind === 'text') {
      const wide = b.size === 'wide' || b.size === 'large';
      x.font = `${b.bold ? 'bold ' : ''}${(b.size === 'tall' || b.size === 'large') ? 40 : 20}px Consolas, monospace`;
      x.fillStyle = '#000'; x.textBaseline = 'top';
      const cw = dots / (dots === 576 ? 48 : 32) * (wide ? 2 : 1);
      [...b.text].forEach((ch, i) => x.fillText(ch, 20 + i * cw, 20 + top + 4));
    } else if (b.kind === 'image') {
      const img = x.createImageData(b.w, b.h); const rb = Math.ceil(b.w / 8);
      for (let yy = 0; yy < b.h; yy++) for (let xx = 0; xx < b.w; xx++) {
        const on = b.bytes[yy * rb + (xx >> 3)] & (0x80 >> (xx & 7)); const i = (yy * b.w + xx) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = on ? 0 : 255; img.data[i + 3] = 255;
      }
      const left = b.align === 'center' ? (dots - b.w) / 2 : b.align === 'right' ? dots - b.w : 0;
      x.putImageData(img, 20 + left, 20 + top);
    }
  }
  return c.toDataURL('image/png');
}
