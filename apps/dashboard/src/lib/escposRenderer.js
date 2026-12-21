// scripts/escpos-renderer/buffer-shim.js
var PrinterBuffer = typeof globalThis.Buffer !== "undefined" ? globalThis.Buffer : { from: (a) => Uint8Array.from(a) };

// shared/printing/src/document.ts
var DocBuilder = class {
  constructor(columns) {
    this.columns = columns;
    this.blocks = [];
    this.useFontB = false;
  }
  /** Pre-formatted lines from layout.ts go through here unchanged. */
  line(text, opts = {}) {
    this.blocks.push({
      kind: "text",
      text,
      align: opts.align ?? "left",
      size: opts.size ?? "normal",
      bold: opts.bold ?? false
    });
    return this;
  }
  lines(texts, opts = {}) {
    for (const t of texts) this.line(t, opts);
    return this;
  }
  blank(n = 1) {
    for (let i = 0; i < n; i++) this.line("");
    return this;
  }
  /** Multilingual: a line drawn as an image (ScriptBlock). */
  script(block) {
    this.blocks.push({ kind: "script", ...block });
    return this;
  }
  image(raster, align = "center") {
    this.blocks.push({ kind: "image", raster, align });
    return this;
  }
  feed(lines) {
    this.blocks.push({ kind: "feed", lines });
    return this;
  }
  /** A540: a thin gap of `dots` printer dots between two lines. */
  gap(dots) {
    this.blocks.push({ kind: "gap", dots });
    return this;
  }
  cut() {
    this.blocks.push({ kind: "cut" });
    return this;
  }
  drawer() {
    this.blocks.push({ kind: "drawer" });
    return this;
  }
  /** Blocks emitted so far. Lets a caller tell whether a section printed
   *  anything without inspecting the blocks themselves. */
  get length() {
    return this.blocks.length;
  }
  /** A530: normal-size lines at `dots` apart (see Document.lineSpacing). */
  lineSpacing(dots) {
    this.spacing = dots;
    return this;
  }
  /** A530: feed only `lines` before a cut (see Document.cutFeed). */
  cutFeed(lines) {
    this.cutFeedLines = lines;
    return this;
  }
  /** A543: the whole document in the printer's Font B (see Document.font). The caller lays it out at
   *  columnsFor(width, 'B') — this does not re-flow anything. */
  fontB() {
    this.useFontB = true;
    return this;
  }
  build() {
    const doc = { columns: this.columns, blocks: this.blocks };
    if (this.spacing !== void 0) doc.lineSpacing = this.spacing;
    if (this.cutFeedLines !== void 0) doc.cutFeed = this.cutFeedLines;
    if (this.useFontB) doc.font = "B";
    return doc;
  }
};

// shared/printing/src/money.ts
var MICROS = 1e6;
var MAX_SAFE_CENTS = 9e9;
function grossToNetMicros(gross, vatRate, ctlRate) {
  const rateBps = Math.round((vatRate + ctlRate) * 100);
  return Math.round(gross * MICROS * 1e4 / (1e4 + rateBps));
}
function microsToCents(m) {
  return Math.round(m / MICROS);
}
function splitTax(lineGrosses, total, vatRate, ctlRate, discount = 0) {
  if (!Number.isInteger(total)) {
    throw new Error(`total must be integer cents, got ${total}`);
  }
  if (Math.abs(total) > MAX_SAFE_CENTS) {
    throw new Error(`total ${total} exceeds the safe integer range for micro-cent arithmetic`);
  }
  if (!Number.isInteger(discount) || discount < 0) {
    throw new Error(`discount must be non-negative integer cents, got ${discount}`);
  }
  const summed = lineGrosses.reduce((a, b) => a + b, 0);
  if (summed - discount !== total) {
    throw new Error(`line grosses sum to ${summed}${discount ? ` less a discount of ${discount}` : ""} but order total is ${total}`);
  }
  const netMicrosPerLine = lineGrosses.map((g) => grossToNetMicros(g, vatRate, ctlRate));
  const discountMicros = discount ? grossToNetMicros(discount, vatRate, ctlRate) : 0;
  const netMicrosTotal = netMicrosPerLine.reduce((a, b) => a + b, 0) - discountMicros;
  const subtotal = microsToCents(netMicrosTotal);
  const ctl = microsToCents(Math.round(netMicrosTotal * Math.round(ctlRate * 100) / 1e4));
  const vat = microsToCents(Math.round(netMicrosTotal * Math.round(vatRate * 100) / 1e4));
  return {
    subtotal,
    discount: microsToCents(discountMicros),
    ctl,
    vat,
    roundOff: total - (subtotal + ctl + vat),
    total,
    lineNets: netMicrosPerLine.map(microsToCents)
  };
}
function netOf(gross, vatRate, ctlRate) {
  return microsToCents(grossToNetMicros(gross, vatRate, ctlRate));
}
function formatCents(c) {
  const neg = c < 0;
  const abs = Math.abs(c);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const grouped = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${grouped}.${String(frac).padStart(2, "0")}`;
}

// shared/printing/src/layout.ts
function columnsFor(paperWidthMm, font = "A") {
  if (font === "B") return paperWidthMm === 80 ? 64 : 42;
  return paperWidthMm === 80 ? 48 : 32;
}
function sanitize(s) {
  return s.replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...").replace(/[\u00A0\u2007\u202F]/g, " ").replace(/[^\x20-\x7E]/g, "");
}
function center(cols, text) {
  const t = sanitize(text).slice(0, cols);
  const pad = Math.max(0, Math.floor((cols - t.length) / 2));
  return " ".repeat(pad) + t;
}
function rule(cols, ch = "-") {
  return ch.repeat(cols);
}
function pair(cols, left, right) {
  const l = sanitize(left);
  const r = sanitize(right);
  const gap = cols - l.length - r.length;
  if (gap < 1) {
    const keep = Math.max(0, cols - r.length - 1);
    return l.slice(0, keep) + " " + r;
  }
  return l + " ".repeat(gap) + r;
}
function pairOrStack(cols, left, right) {
  const l = sanitize(left);
  const r = sanitize(right);
  if (l.length + r.length + 1 <= cols) return [pair(cols, l, r)];
  return [l.slice(0, cols), " ".repeat(Math.max(0, cols - r.length)) + r.slice(0, cols)];
}
function hangingWrap(text, width, indent) {
  const prefix = sanitize(text.slice(0, indent));
  const rest = text.slice(indent);
  const segs = wrap(rest, Math.max(1, width - indent));
  return segs.map((s, i) => (i === 0 ? prefix : " ".repeat(indent)) + s);
}
function indentedWrap(cols, text, indent) {
  const pad = " ".repeat(indent);
  return wrap(text, Math.max(1, cols - indent)).map((l) => pad + l);
}
function variantLabel(product, option) {
  const p = sanitize(product).trim();
  const v = sanitize(option).trim();
  const head = v.slice(0, p.length);
  if (p && head.toLowerCase() === p.toLowerCase() && !/[A-Za-z0-9]/.test(v.charAt(p.length))) {
    return v.slice(p.length).replace(/^[\s\-:,/|]+/, "").trim();
  }
  return v;
}
function nameWithVariant(product, options) {
  const name = sanitize(product).trim();
  const seen = /* @__PURE__ */ new Set();
  const parts = options.map((o) => variantLabel(name, o)).filter((o) => {
    const k = o.toLowerCase();
    if (!o || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return parts.length ? `${name} - ${parts.join(", ")}` : name;
}
function itemColumns(cols) {
  const amt = cols >= 48 ? 12 : 10;
  const qty = cols >= 48 ? 5 : 4;
  return { name: cols - amt - qty, qty, amt };
}
function itemRow(cols, name, qty, amt) {
  const c = itemColumns(cols);
  const segments = wrap(sanitize(name), c.name - 1);
  return segments.map((seg, i) => {
    const namePart = seg.padEnd(c.name, " ");
    if (i > 0) return namePart.trimEnd();
    return namePart + qty.padStart(c.qty, " ") + amt.padStart(c.amt, " ");
  });
}
function subRow(cols, text, amt, indent = 2) {
  const body = " ".repeat(indent) + sanitize(text);
  if (!amt) return wrap(body, cols).map((l, i) => i === 0 ? l : " ".repeat(indent) + l.trimStart());
  const amtW = itemColumns(cols).amt;
  const avail = cols - amtW;
  if (body.length <= avail) return [body.padEnd(avail, " ") + amt.padStart(amtW, " ")];
  const wrapped = wrap(body, cols);
  return [...wrapped, "".padEnd(avail, " ") + amt.padStart(amtW, " ")];
}
function wrapAuthored(text, width) {
  return text.split(/\r?\n/).flatMap((line) => line.trim() ? wrap(line.trim(), width) : [""]);
}
function wrap(text, width) {
  const t = sanitize(text);
  if (width <= 0) return [t];
  if (t.length <= width) return [t];
  const out = [];
  let line = "";
  for (const word of t.split(/\s+/)) {
    if (!line.length) {
      line = word;
    } else if (line.length + 1 + word.length <= width) {
      line += " " + word;
    } else {
      out.push(line);
      line = word;
    }
    while (line.length > width) {
      out.push(line.slice(0, width));
      line = line.slice(width);
    }
  }
  if (line.length) out.push(line);
  return out;
}

// shared/printing/src/raster.ts
var RECEIPT_LOGO_MAX_WIDTH = 384;
var PRINTER_MAX_DOTS = 576;
var RECEIPT_LOGO_MAX_HEIGHT = 288;
var RECEIPT_LOGO_PRINT_MAX_HEIGHT = 120;
var DEFAULT_THRESHOLD = 128;
var bytesPerRow = (width) => Math.ceil(width / 8);
function monoRasterFromRGBA(rgba, width, height, opts = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`raster: bad dimensions ${width}x${height}`);
  }
  if (rgba.length !== width * height * 4) {
    throw new Error(`raster: expected ${width * height * 4} RGBA bytes for ${width}x${height}, got ${rgba.length}`);
  }
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const maxW = opts.maxWidth ?? RECEIPT_LOGO_MAX_WIDTH;
  const maxH = opts.maxHeight ?? RECEIPT_LOGO_MAX_HEIGHT;
  const lum = new Float32Array(width * height);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    const r = rgba[p] * a + 255 * (1 - a);
    const g = rgba[p + 1] * a + 255 * (1 - a);
    const b = rgba[p + 2] * a + 255 * (1 - a);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const scale = Math.min(1, maxW / width, maxH / height);
  const outW = Math.max(1, Math.floor(width * scale));
  const outH = Math.max(1, Math.floor(height * scale));
  const out = new Uint8Array(bytesPerRow(outW) * outH);
  const stride = bytesPerRow(outW);
  for (let y = 0; y < outH; y++) {
    const y0 = Math.floor(y / scale), y1 = Math.max(y0 + 1, Math.floor((y + 1) / scale));
    for (let x = 0; x < outW; x++) {
      const x0 = Math.floor(x / scale), x1 = Math.max(x0 + 1, Math.floor((x + 1) / scale));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < height; yy++) {
        for (let xx = x0; xx < x1 && xx < width; xx++) {
          sum += lum[yy * width + xx];
          n++;
        }
      }
      if ((n ? sum / n : 255) < threshold) out[y * stride + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  return { width: outW, height: outH, bytes: out };
}
var FIT_INK_SHARE = 0.4;
function fitMonoRaster(r, maxWidth, maxHeight) {
  const scale = Math.min(1, maxWidth / r.width, maxHeight / r.height);
  if (scale >= 1) return r;
  const outW = Math.max(1, Math.min(maxWidth, Math.round(r.width * scale)));
  const outH = Math.max(1, Math.min(maxHeight, Math.round(r.height * scale)));
  const sx = r.width / outW, sy = r.height / outH;
  const inStride = bytesPerRow(r.width), outStride = bytesPerRow(outW);
  const black = (x, y) => (r.bytes[y * inStride + (x >> 3)] & 128 >> (x & 7)) !== 0;
  const spans = (n, s, limit) => Array.from({ length: n }, (_, i) => {
    const a = i * s, b = Math.min(limit, (i + 1) * s), parts = [];
    for (let k = Math.floor(a); k < b; k++) parts.push([k, Math.min(b, k + 1) - Math.max(a, k)]);
    return parts;
  });
  const xs = spans(outW, sx, r.width), ys = spans(outH, sy, r.height);
  const out = new Uint8Array(outStride * outH);
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      let ink = 0, area = 0;
      for (const [yy, wy] of ys[y]) for (const [xx, wx] of xs[x]) {
        const w = wx * wy;
        area += w;
        if (black(xx, yy)) ink += w;
      }
      if (area > 0 && ink / area >= FIT_INK_SHARE - 1e-9) out[y * outStride + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  return { width: outW, height: outH, bytes: out };
}
var PREFIX = "mono1:";
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
function base64Encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[(a & 3) << 4 | (b ?? 0) >> 4] + (i + 1 < bytes.length ? B64[(b & 15) << 2 | (c ?? 0) >> 6] : "=") + (i + 2 < bytes.length ? B64[c & 63] : "=");
  }
  return out;
}
function base64Decode(s) {
  if (!B64_RE.test(s)) return null;
  s = s.replace(/=+$/, "");
  if (s.length % 4 === 1) return null;
  s += "=".repeat((4 - s.length % 4) % 4);
  const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0;
  const out = new Uint8Array(s.length / 4 * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n = B64.indexOf(s[i]) << 18 | B64.indexOf(s[i + 1]) << 12 | (s[i + 2] === "=" ? 0 : B64.indexOf(s[i + 2])) << 6 | (s[i + 3] === "=" ? 0 : B64.indexOf(s[i + 3]));
    out[o++] = n >> 16;
    if (o < out.length) out[o++] = n >> 8 & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}
function monoRasterToString(r) {
  assertRaster(r);
  return `${PREFIX}${r.width}:${r.height}:${base64Encode(r.bytes)}`;
}
function monoRasterFromString(s) {
  if (!s || !s.startsWith(PREFIX)) return null;
  const parts = s.slice(PREFIX.length).split(":");
  if (parts.length !== 3) return null;
  const width = Number(parts[0]), height = Number(parts[1]);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null;
  if (width > PRINTER_MAX_DOTS) return null;
  const bytes = base64Decode(parts[2]);
  if (!bytes || bytes.length !== bytesPerRow(width) * height) return null;
  return { width, height, bytes };
}
function assertRaster(r) {
  if (r.width <= 0 || r.width > PRINTER_MAX_DOTS || r.height <= 0) {
    throw new Error(`raster: ${r.width}x${r.height} is outside what a printer accepts`);
  }
  if (r.bytes.length !== bytesPerRow(r.width) * r.height) {
    throw new Error(`raster: ${r.bytes.length} bytes does not match ${r.width}x${r.height}`);
  }
}
function monoRasterToAscii(r, black = "#", white = " ") {
  const stride = bytesPerRow(r.width);
  const rows = [];
  for (let y = 0; y < r.height; y++) {
    let row = "";
    for (let x = 0; x < r.width; x++) row += r.bytes[y * stride + (x >> 3)] & 128 >> (x & 7) ? black : white;
    rows.push(row);
  }
  return rows;
}

// shared/printing/src/words.ts
var PRINT_WORDS_EN = {
  // Banners
  "void": "VOID",
  "moved": "MOVED",
  "duplicate": "Duplicate Print",
  "proforma": "BILL - NOT A RECEIPT",
  // The order type, in capitals (production tickets) and as a title (receipt)
  "typeCaps.takeaway": "TAKEAWAY",
  "typeCaps.dine_in": "DINE IN",
  "typeCaps.delivery": "DELIVERY",
  "typeCaps.counter": "COUNTER",
  "type.takeaway": "Takeaway",
  "type.dine_in": "Dine In",
  "type.delivery": "Delivery",
  "type.counter": "Counter",
  // Production tickets (kitchen, dispatch)
  "ticket.order": "Order  {number}",
  "ticket.cashier": "Cashier  {name}",
  "ticket.table": "Table  {table}",
  "ticket.fromTable": "From table  {table}",
  "ticket.rider": "Rider  {name}",
  "ticket.note": "NOTE: {note}",
  "ticket.reprint": "REPRINT  {at}  (#{count})",
  "ticket.itemsToCook": "{count} items to cook",
  "ticket.bags": "{count} bags",
  // Customer receipt — the order's details
  "receipt.pin": "PIN: {pin}",
  "receipt.tel": "Tel: {tel}",
  "receipt.type": "Type: {type}",
  "receipt.billNo": "Bill No.: {number}",
  "receipt.deliveryBoy": "Delivery Boy: {name}",
  "receipt.table": "Table: {table}",
  "receipt.cashier": "Cashier: {name}",
  "receipt.date": "Date: {at}",
  "receipt.reprintAt": "RePrint T.: {at}",
  "receipt.voided": "Voided: {at} by {by}",
  "receipt.kots": "Kots: {count}",
  "receipt.buyerPin": "Buyer PIN: {pin}",
  "receipt.note": "Note: {note}",
  // Customer receipt — the items and the money
  "receipt.item": "Item",
  "receipt.qty": "Qty",
  "receipt.amt": "Amt",
  "receipt.totalQty": "Total Qty:",
  "receipt.discount": "Discount:",
  "receipt.subtotal": "SubTotal:",
  "receipt.ctl": "CTL ({rate}%)",
  "receipt.vat": "VAT ({rate}%)",
  "receipt.roundOff": "Round Off:",
  "receipt.total": "Total:",
  "receipt.tip": "Tip:",
  "receipt.deliveryFee": "Delivery fee:",
  "receipt.delivery": "Delivery:",
  "receipt.free": "FREE",
  "receipt.pay": "PAY: {amount}",
  "receipt.account": "Account: {account}",
  "receipt.change": "CHANGE",
  "receipt.payCash": "CASH",
  "receipt.payCard": "CARD",
  "receipt.thankYou": "Thank you for your business!",
  "receipt.taxOnRequest": "TAX RECEIPT UPON REQUEST"
};
var PRINT_WORD_KEYS = Object.keys(PRINT_WORDS_EN);
function fillWords(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name) => name in vars ? String(vars[name]) : whole);
}
var ENGLISH_PRINT = {
  code: "en",
  dir: "ltr",
  latin: true,
  say: (key, vars) => fillWords(PRINT_WORDS_EN[key], vars)
};

// shared/printing/src/voice.ts
function paperDots(paperWidthMm) {
  return paperWidthMm === 80 ? 576 : 384;
}
var GLOSS_KEEPS = /* @__PURE__ */ new Set(["rate", "count", "type"]);
function languagesFor(languages, kind) {
  const list = (languages?.[kind] ?? []).filter((l) => !!l && typeof l.say === "function");
  if (!list.length) return [ENGLISH_PRINT];
  return list.filter((l, i) => list.findIndex((m) => m.code === l.code) === i);
}
var Voice = class {
  constructor(d, cols, paperWidthMm, languages) {
    this.d = d;
    this.cols = cols;
    this.primary = languages[0] ?? ENGLISH_PRINT;
    this.glosses = languages.slice(1);
    this.drawn = !this.primary.latin;
    this.rtl = this.drawn && this.primary.dir === "rtl";
    this.dots = paperDots(paperWidthMm);
  }
  /** The words in the primary language. */
  say(key, vars) {
    return this.primary.say(key, varsIn(vars, this.primary));
  }
  /** The words in English (a drawn line's twin, printed if nothing draws it). */
  english(key, vars) {
    return ENGLISH_PRINT.say(key, varsIn(vars, ENGLISH_PRINT));
  }
  /** A second language's words for a line: its labels, the values it keeps (GLOSS_KEEPS) — the rest blank, trimmed. */
  glossSay(g, key, vars) {
    const all = varsIn(vars, g);
    if (!all) return g.say(key);
    const kept = {};
    for (const [k, val] of Object.entries(all)) kept[k] = GLOSS_KEEPS.has(k) ? val : "";
    return g.say(key, kept).replace(/\s{2,}/g, " ").replace(/\s*\(#\)\s*/g, " ").trim();
  }
  /**
   * A point `chars` columns in from the reading START of the line (0 = the start edge) — the left on English paper, the
   * right on Arabic. `anchor` 'start' keeps the text on that side of the point.
   */
  at(chars, anchor, lang = this.primary) {
    const f = Math.max(0, Math.min(1, chars / this.cols));
    const rtl = lang.dir === "rtl" && !lang.latin;
    const x = rtl ? 1 - f : f;
    if (anchor === "center") return { x, anchor: "center" };
    const startSide = rtl ? "right" : "left";
    const endSide = rtl ? "left" : "right";
    return { x, anchor: anchor === "start" ? startSide : endSide };
  }
  /** One drawn line in `lang` (ScriptBlock). */
  draw(lang, parts, opts, fallback, fallbackAlign = "left") {
    this.d.script({
      parts: parts.filter((p) => p.text !== ""),
      dir: lang.dir,
      lang: lang.code,
      size: opts.size ?? "normal",
      bold: opts.bold ?? false,
      widthDots: this.dots,
      fallback: fallback === null ? null : sanitize(fallback).slice(0, this.cols),
      fallbackAlign
    });
  }
  /** The words drawn from the start edge (Arabic: the right), `indent` columns in, wrapping when too long. */
  drawStart(text, opts, fallback, indent = 0) {
    this.draw(this.primary, [{ text, ...this.at(indent, "start") }], opts, fallback);
  }
  /**
   * The same words in each second language, under the line ("both"): Kiswahili as text, Arabic drawn. Normal size. Placed
   * by the LINE's layout (the English one above it), so each word sits under the words it translates.
   */
  gloss(key, vars, shape = "start", opts = {}) {
    for (const g of this.glosses) {
      const text = this.glossSay(g, key, vars);
      if (g.latin) {
        this.d.line(shape === "center" ? center(this.cols, text) : sanitize(text).slice(0, this.cols), { bold: opts.bold });
      } else {
        this.draw(
          g,
          [{ text, ...shape === "center" ? { x: 0.5, anchor: "center" } : this.at(0, "start") }],
          { bold: opts.bold },
          null
        );
      }
    }
  }
  /**
   * Text a person typed, centred, whatever the printout's language — the business's name in its second language (client,
   * 2026-12-21: "their arabic name above their english name"). Latin letters print as printer text; any other script is
   * drawn. Undrawn (a printer path with no drawing), it prints `fallback` instead — null = nothing (the English name beside
   * it still names the business).
   */
  typedCentred(text, lang, dir, opts = {}, fallback = null) {
    if (/^[\x20-\x7e]*$/.test(text)) {
      this.d.line(center(this.cols, text), { bold: opts.bold });
      return;
    }
    this.d.script({
      parts: [{ text, x: 0.5, anchor: "center" }],
      dir,
      lang,
      size: opts.size ?? "normal",
      bold: opts.bold ?? false,
      widthDots: this.dots,
      fallback: fallback === null ? null : sanitize(fallback).slice(0, this.cols),
      fallbackAlign: "center"
    });
  }
  // ── The shapes a printout's lines take ────────────────────────────────────────────────────────────────────────────
  /** A second language's line under the English one, as printer text (a Latin second language). */
  glossText(text) {
    this.d.line(sanitize(text).slice(0, this.cols));
  }
  /** A banner (VOID, Duplicate Print): centred, as large as asked. */
  banner(key, opts) {
    const text = this.say(key);
    if (!this.drawn) this.d.line(text, { ...opts, align: "center" });
    else this.draw(this.primary, [{ text, x: 0.5, anchor: "center" }], opts, this.english(key), "center");
    this.gloss(key, void 0, "center", { bold: opts.bold });
  }
  /** A centred line of ZapTill's words (PIN, Tel, TAX RECEIPT UPON REQUEST). */
  centred(key, vars) {
    const text = this.say(key, vars);
    if (!this.drawn) this.d.line(center(this.cols, text));
    else this.draw(this.primary, [{ text, x: 0.5, anchor: "center" }], {}, center(this.cols, this.english(key, vars)));
    this.gloss(key, vars, "center");
  }
  /**
   * A line of words from the start edge (Type, Bill No., Cashier…). `lay` is how printer text lays it out (one row, or
   * wrapped rows); a drawn line wraps itself.
   */
  text(key, vars, opts, lay = (s) => [s], indent = 0) {
    const text = this.say(key, vars);
    if (!this.drawn) {
      const rows = lay(text);
      if (rows.length === 1) this.d.line(rows[0], opts);
      else this.d.lines(rows, opts);
    } else {
      this.drawStart(text, opts ?? {}, lay(this.english(key, vars))[0] ?? "", indent);
    }
    this.gloss(key, vars, "start", { bold: opts?.bold });
  }
  /** A label and its value at the far side (SubTotal … 1,000.00). The value is printed once, whatever the languages. */
  pair(key, vars, value, opts) {
    this.pairLabel(this.say(key, vars), value, opts, pair(this.cols, this.english(key, vars), value));
    this.gloss(key, vars, "start", { bold: opts?.bold });
  }
  /** A pair whose label is data, not ZapTill's words (an offer's name, a payment method ZapTill has no word for). */
  pairLabel(label, value, opts, fallback) {
    if (!this.drawn) this.d.line(pair(this.cols, label, value), opts);
    else this.draw(
      this.primary,
      [{ text: label, ...this.at(0, "start") }, { text: value, ...this.at(this.cols, "end") }],
      opts ?? {},
      fallback ?? pair(this.cols, label, value)
    );
  }
  /** Two things on one line, one at each side (compact receipt, production header) — drawn mirrored. */
  twoUp(start, end, lay, englishLay, opts) {
    if (!this.drawn) {
      this.d.lines(lay(), opts);
      return;
    }
    this.draw(
      this.primary,
      [{ text: start, ...this.at(0, "start") }, { text: end, ...this.at(this.cols, "end") }],
      opts ?? {},
      englishLay()[0] ?? ""
    );
  }
};
var RTL_LETTERS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
function sealValue(value) {
  const s = String(value);
  return !s || RTL_LETTERS.test(s) ? s : `\u2066${s}\u2069`;
}
function varsIn(vars, lang) {
  const all = typeof vars === "function" ? vars(lang) : vars;
  if (!all || lang.latin || lang.dir !== "rtl") return all;
  const sealed = {};
  for (const [k, v] of Object.entries(all)) sealed[k] = typeof v === "number" ? v : sealValue(v);
  return sealed;
}

// shared/printing/src/render.ts
var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var p2 = (n) => String(n).padStart(2, "0");
function shortStamp(d) {
  return `${DAYS[d.getDay()]} ${p2(d.getDate())} ${MONTHS[d.getMonth()]} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
function fullStamp(d) {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}
function compactStamp(d) {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${p2(d.getFullYear() % 100)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
var RECEIPT_LINE_SPACING_DOTS = 30;
var COMPACT_CUT_FEED = 1;
var INFO_GAP_DOTS = 10;
var KITCHEN_FONT_B_LINE_SPACING_DOTS = 24;
var ITEM_GAP_DOTS = 10;
var PRODUCTION_CUT_FEED = 1;
function rate(n) {
  return String(Number(n.toFixed(2)));
}
function describeAttributes(unit) {
  if (!unit.attributes.length) return "";
  const total = unit.attributes.reduce((a, x) => a + x.count, 0);
  if (unit.attributes.length === 1) {
    const only = unit.attributes[0];
    const whole = only.count >= unit.portions && unit.portions > 1;
    return whole ? `all ${only.option}` : only.option;
  }
  return unit.attributes.filter((a) => a.count > 0).map((a) => total === unit.portions ? `${a.count} ${a.option}` : `${a.count} x ${a.option}`).join(", ");
}
function isMeasured(line) {
  return !!line.measureUnit || !Number.isInteger(line.quantity);
}
function measureQty(q) {
  if (Number.isInteger(q)) return String(q);
  return String(Math.round(q * 1e3) / 1e3);
}
function measureText(line) {
  const unit = line.measureUnit;
  if (unit === "g") return `${Math.round(line.quantity * 1e3)} g`;
  if (unit === "kg") return `${(Math.round(line.quantity * 1e3) / 1e3).toFixed(3)} kg`;
  return unit ? `${measureQty(line.quantity)} ${unit}` : measureQty(line.quantity);
}
function perUnitPrice(cents) {
  return cents % 100 === 0 ? String(cents / 100) : formatCents(cents);
}
function measureRow(line) {
  const per = line.measureUnit === "g" ? "kg" : line.measureUnit;
  return `${measureText(line)} @ ${perUnitPrice(line.unitPrice)}${per ? `/${per}` : ""}`;
}
function visibleUnits(line, ctx) {
  const { station } = ctx;
  if (station.includeUnits === "none") return [];
  let units = line.units;
  if (station.includeUnits === "routed") {
    units = units.filter((u) => u.stationIds.includes(station.id));
  }
  if (!station.showUnchangedUnits) {
    units = units.filter((u) => u.chosen || u.priceDelta !== 0 || u.attributes.length > 0);
  }
  return units;
}
function variantUnit(line) {
  const key = (s) => sanitize(s).trim().toLowerCase();
  const name = key(line.name);
  if (!name) return void 0;
  return line.units.find((u) => u.attributes.length > 0 && u.quantity === 1 && u.portions <= 1 && u.priceDelta === 0 && key(u.name) === name);
}
function lineHeading(line) {
  const folded = variantUnit(line);
  if (!folded) return { name: line.name };
  return { name: nameWithVariant(line.name, folded.attributes.map((a) => a.option)), folded };
}
function receiptHeading(line) {
  const options = [];
  const hidden = /* @__PURE__ */ new Set();
  const moved = /* @__PURE__ */ new Set();
  for (const u of line.units) {
    if (!u.attributes.length || u.quantity !== 1 || u.portions > 1 || u.attributes.some((a) => a.priceDelta !== 0)) continue;
    options.push(...u.attributes.filter((a) => a.count > 0).map((a) => a.option));
    if (u.priceDelta === 0) hidden.add(u);
    else moved.add(u);
  }
  return { name: options.length ? nameWithVariant(line.name, options) : line.name, hidden, moved };
}
function lineIn(line, lang) {
  if (lang.code === ENGLISH_PRINT.code) return line;
  return {
    ...line,
    name: line.nameSecond || line.name,
    units: line.units.map((u) => ({
      ...u,
      name: u.nameSecond || u.name,
      attributes: u.attributes.map((a) => ({ ...a, option: a.optionSecond || a.option }))
    }))
  };
}
function orderIn(order, lang) {
  return lang.code === ENGLISH_PRINT.code ? order : { ...order, lines: order.lines.map((l) => lineIn(l, lang)) };
}
function glossNames(v, english, inLang, indent) {
  for (const g of v.glosses) {
    const text = inLang(g);
    if (!text || text === english) continue;
    if (g.latin) for (const row of indentedWrap(v.cols, text, indent)) v.glossText(row);
    else v.draw(g, [{ text, ...v.at(indent, "start") }], {}, null);
  }
}
function lineEarnsPlace(line, visible, station) {
  return line.units.some((u) => !u.modifier) ? visible.some((u) => !u.modifier) : station.includeUnits === "all" || line.stationIds.includes(station.id);
}
function noteRows(note) {
  return (note ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}
function linesByCourse(lines) {
  if (!lines.some((l) => l.course)) return lines;
  const courses = [...new Set(lines.filter((l) => l.course).map((l) => l.course))];
  return [...lines.filter((l) => !l.course), ...courses.flatMap((c) => lines.filter((l) => l.course === c))];
}
function renderProduction(ctx) {
  const { station } = ctx;
  const fontB = station.kind === "kitchen" && ctx.business.kitchenFontB === true;
  const cols = columnsFor(station.paperWidthMm, fontB ? "B" : "A");
  const d = new DocBuilder(cols);
  const v = new Voice(d, cols, station.paperWidthMm, languagesFor(ctx.languages, station.kind));
  const order = orderIn(ctx.order, v.primary);
  if (fontB) d.fontB().lineSpacing(KITCHEN_FONT_B_LINE_SPACING_DOTS);
  d.cutFeed(PRODUCTION_CUT_FEED);
  if (ctx.voided) {
    v.banner("void", { size: "large", bold: true });
    d.line(rule(cols));
  }
  if (ctx.moved) {
    v.banner("moved", { size: "large", bold: true });
    d.line(rule(cols));
  }
  d.line(`* * ${station.name.toUpperCase()} * *`, { align: "center", size: "tall", bold: true });
  d.blank();
  const orderText = (l = v.primary) => l.say("ticket.order", { number: order.billNumber });
  const typeText = (l = v.primary) => l.say(`typeCaps.${order.orderType}`);
  v.twoUp(
    orderText(),
    typeText(),
    () => pairOrStack(cols, orderText(), typeText()),
    () => pairOrStack(cols, orderText(ENGLISH_PRINT), typeText(ENGLISH_PRINT))
  );
  for (const g of v.glosses) glossTwoUp(v, g, v.glossSay(g, "ticket.order", { number: order.billNumber }), typeText(g));
  const cashierText = (l = v.primary) => l.say("ticket.cashier", { name: order.cashierName });
  v.twoUp(
    shortStamp(order.soldAt),
    cashierText(),
    () => pairOrStack(cols, shortStamp(order.soldAt), cashierText()),
    () => pairOrStack(cols, shortStamp(order.soldAt), cashierText(ENGLISH_PRINT))
  );
  for (const g of v.glosses) glossTwoUp(v, g, "", v.glossSay(g, "ticket.cashier", { name: order.cashierName }));
  if (order.orderType === "dine_in" && order.tableNumber) {
    v.text("ticket.table", { table: order.tableNumber }, ctx.moved ? { bold: true } : void 0);
  }
  if (ctx.moved) v.text("ticket.fromTable", { table: ctx.moved.from });
  if (order.orderType === "delivery" && order.deliveryPerson) {
    v.text("ticket.rider", { name: order.deliveryPerson });
  }
  for (const ln of noteRows(order.note)) v.text("ticket.note", { note: ln }, { bold: true }, (s) => indentedWrap(cols, s, 0));
  if (ctx.reprint) {
    v.text("ticket.reprint", { at: fullStamp(ctx.reprint.at), count: ctx.reprint.count });
  }
  d.line(rule(cols));
  let unitRows = 0;
  let printedLines = 0;
  let courseShown;
  for (const line of linesByCourse(order.lines)) {
    const units = visibleUnits(line, ctx);
    if (station.includeUnits !== "none" && !lineEarnsPlace(line, units, station)) continue;
    if (printedLines > 0) d.gap(ITEM_GAP_DOTS);
    printedLines++;
    if (line.course && line.course !== courseShown) {
      const heading2 = `-- ${sanitize(line.course).toUpperCase()} --`;
      if (v.drawn) v.drawStart(heading2, { bold: true }, heading2);
      else d.line(heading2, { bold: true });
      courseShown = line.course;
    }
    const { name, folded } = lineHeading(line);
    const qtyPrefix = `${isMeasured(line) ? measureText(line) : line.quantity}   `;
    const headingWidth = cols;
    const headingOpts = { size: station.emphasizeParent ? "tall" : "normal", bold: true };
    const heading = `${qtyPrefix}${name.toUpperCase()}`;
    if (v.drawn) v.drawStart(heading, headingOpts, hangingWrap(heading, headingWidth, qtyPrefix.length)[0] ?? "");
    else d.lines(hangingWrap(heading, headingWidth, qtyPrefix.length), headingOpts);
    const twin = (g, u) => lineIn(line, g).units[line.units.indexOf(u)] ?? u;
    glossNames(v, name.toUpperCase(), (g) => lineHeading(lineIn(line, g)).name.toUpperCase(), qtyPrefix.length);
    const rows = (text, indent, opts) => {
      if (v.drawn) v.drawStart(text, opts ?? {}, indentedWrap(cols, text, indent)[0] ?? "", indent);
      else d.lines(indentedWrap(cols, text, indent), opts);
    };
    if (line.units.length === 0) {
      unitRows++;
      for (const ln of noteRows(line.note)) rows(`** ${ln}`, 6, { bold: true });
      continue;
    }
    const dishRows = units.filter((u) => !u.modifier).length;
    unitRows += line.units.some((u) => !u.modifier) ? dishRows : 1;
    for (const u of units) {
      if (u === folded) continue;
      if (u.modifier) {
        const times = u.quantity > 1 ? ` x${u.quantity}` : "";
        rows(`+ ${u.name}${times}`, 6);
        glossNames(v, `+ ${u.name}`, (g) => `+ ${twin(g, u).name}`, 6);
        continue;
      }
      const attrs = describeAttributes(u);
      const qty = u.quantity > 1 ? ` x${u.quantity}` : "";
      const inline = station.attributeStyle === "inline-when-simple" && attrs ? ` (${attrs})` : "";
      rows(`${u.name}${qty}${inline}`, 6);
      const inlineIn = (t) => inline ? ` (${describeAttributes(t)})` : "";
      glossNames(v, `${u.name}${inline}`, (g) => `${twin(g, u).name}${inlineIn(twin(g, u))}`, 6);
      if (attrs && !inline) {
        rows(attrs, 8);
        glossNames(v, attrs, (g) => describeAttributes(twin(g, u)), 8);
      }
    }
    for (const ln of noteRows(line.note)) rows(`** ${ln}`, 6, { bold: true });
  }
  d.line(rule(cols));
  if (station.showFooterCount) {
    if (station.kind === "kitchen") v.centred("ticket.itemsToCook", { count: unitRows });
    else v.centred("ticket.bags", { count: printedLines });
  }
  return d.build();
}
function glossTwoUp(v, g, start, end) {
  if (g.latin) {
    v.glossText(start && end ? pair(v.cols, start, end) : start ? start : pair(v.cols, "", end));
    return;
  }
  v.draw(g, [{ text: start, ...v.at(0, "start") }, { text: end, ...v.at(v.cols, "end") }], {}, null);
}
function renderReceipt(ctx) {
  const { business, station } = ctx;
  const cols = columnsFor(station.paperWidthMm);
  const c = itemColumns(cols);
  const d = new DocBuilder(cols);
  const v = new Voice(d, cols, station.paperWidthMm, languagesFor(ctx.languages, "receipt"));
  const order = orderIn(ctx.order, v.primary);
  const typeTitle = (l = v.primary) => l.say(`type.${order.orderType}`);
  const classic = business.receiptClassic ?? {};
  const full = classic.compactLayout !== true;
  if (classic.spacing !== true) d.lineSpacing(RECEIPT_LINE_SPACING_DOTS);
  if (classic.extraFeed !== true) d.cutFeed(COMPACT_CUT_FEED);
  const minorRule = () => {
    if (full) d.line(rule(cols));
  };
  let infoLines = 0;
  const info = (key, vars) => {
    if (full && infoLines++ > 0) d.gap(INFO_GAP_DOTS);
    v.text(key, vars);
  };
  if (ctx.voided) {
    v.banner("void", { size: "large", bold: true });
    d.line(rule(cols));
  }
  if (ctx.reprint) {
    v.banner("duplicate", { size: "tall", bold: true });
    d.line(rule(cols));
  }
  if (ctx.proforma) {
    v.banner("proforma", { size: "tall", bold: true });
    d.line(rule(cols));
  }
  if (business.logoRaster) {
    d.image(classic.fullLogo === true ? business.logoRaster : fitMonoRaster(business.logoRaster, RECEIPT_LOGO_MAX_WIDTH, RECEIPT_LOGO_PRINT_MAX_HEIGHT), "center");
  }
  const nameLines = business.nameLines ?? [{ text: business.name, lang: "en", dir: "ltr", english: true }];
  for (const n of nameLines) {
    if (n.english) d.line(center(cols, n.text), { bold: true });
    else v.typedCentred(n.text, n.lang, n.dir, { bold: true }, nameLines.some((x) => x.english) ? null : business.name);
  }
  if (business.branchName) d.line(center(cols, business.branchName));
  if (business.header) {
    for (const ln of business.header.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
      d.line(center(cols, ln));
    }
  }
  if (business.kraPin) v.centred("receipt.pin", { pin: business.kraPin });
  if (business.telephone) v.centred("receipt.tel", { tel: business.telephone });
  d.line(rule(cols));
  if (full) {
    v.text("receipt.type", (l) => ({ type: typeTitle(l) }));
    d.line(rule(cols));
    if (!ctx.proforma) info("receipt.billNo", { number: order.billNumber });
  } else if (ctx.proforma) {
    v.text("receipt.type", (l) => ({ type: typeTitle(l) }));
  } else {
    const both = (l) => {
      const bill = l.say("receipt.billNo", { number: order.billNumber });
      const labelled = l.say("receipt.type", { type: typeTitle(l) });
      const type = labelled.length + 1 + sanitize(bill).length <= cols ? labelled : typeTitle(l);
      return { type, bill };
    };
    const p = both(v.primary), e = both(ENGLISH_PRINT);
    v.twoUp(p.type, p.bill, () => pairOrStack(cols, p.type, p.bill), () => pairOrStack(cols, e.type, e.bill));
    for (const g of v.glosses) glossTwoUp(v, g, typeTitle(g), v.glossSay(g, "receipt.billNo", { number: order.billNumber }));
  }
  if (order.orderType === "delivery") info("receipt.deliveryBoy", { name: order.deliveryPerson ?? "" });
  if (order.orderType === "dine_in" && order.tableNumber) info("receipt.table", { table: order.tableNumber });
  if (full) {
    info("receipt.cashier", { name: order.cashierName });
    info("receipt.date", { at: fullStamp(order.soldAt) });
  } else {
    const who = v.say("receipt.cashier", { name: order.cashierName });
    const stampFor = (w) => sanitize(w).length + 1 + 19 <= cols ? fullStamp(order.soldAt) : compactStamp(order.soldAt);
    const stamp2 = stampFor(who);
    const enWho = v.english("receipt.cashier", { name: order.cashierName });
    v.twoUp(who, stamp2, () => pairOrStack(cols, who, stamp2), () => pairOrStack(cols, enWho, stampFor(enWho)));
    for (const g of v.glosses) glossTwoUp(v, g, v.glossSay(g, "receipt.cashier", { name: order.cashierName }), "");
  }
  if (ctx.reprint) info("receipt.reprintAt", { at: fullStamp(ctx.reprint.at) });
  if (ctx.voided) {
    const vars = { at: fullStamp(ctx.voided.at), by: ctx.voided.by };
    if (full) info("receipt.voided", vars);
    else v.text("receipt.voided", vars, void 0, (s) => wrap(s, cols));
  }
  if (full && business.kitchenTickets !== false) info("receipt.kots", { count: order.kotCount });
  if (order.buyerPin) info("receipt.buyerPin", { pin: order.buyerPin });
  for (const ln of noteRows(order.note)) v.text("receipt.note", { note: ln }, void 0, (s) => subRow(cols, s, void 0, 0));
  minorRule();
  const fit = (s, w) => s.length > w ? s.slice(0, Math.max(1, w)) : s;
  const heads = (l) => ({ item: l.say("receipt.item"), qty: l.say("receipt.qty"), amt: l.say("receipt.amt") });
  const h = heads(v.primary);
  const headRow = (x) => fit(x.item, c.name - 1).padEnd(c.name) + fit(x.qty, c.qty - 1).padStart(c.qty) + fit(x.amt, c.amt - 1).padStart(c.amt);
  if (!v.drawn) d.line(headRow(h));
  else v.draw(v.primary, [
    { text: h.item, ...v.at(0, "start") },
    { text: h.qty, ...v.at(c.name + c.qty, "end") },
    { text: h.amt, ...v.at(cols, "end") }
  ], {}, headRow(heads(ENGLISH_PRINT)));
  for (const g of v.glosses) {
    const x = heads(g);
    if (g.latin) v.glossText(headRow(x));
    else v.draw(g, [
      { text: x.item, ...v.at(0, "start") },
      { text: x.qty, ...v.at(c.name + c.qty, "end") },
      { text: x.amt, ...v.at(cols, "end") }
    ], {}, null);
  }
  d.line(rule(cols));
  const tax = splitTax(
    order.lines.map((l) => l.lineTotal),
    order.total,
    business.vatRate,
    business.ctlRate,
    order.discount ?? 0
  );
  const tip = Math.max(0, order.tip ?? 0);
  const deliveryFee = order.deliveryFree ? 0 : Math.max(0, order.deliveryFee ?? 0);
  let totalQty = 0;
  let lastHadSubLines = false;
  const drawnItem = (name, qty, amt, english) => {
    if (sanitize(name).length > c.name - 1) {
      v.drawStart(name, {}, english);
      v.draw(v.primary, [{ text: qty, ...v.at(c.name + c.qty, "end") }, { text: amt, ...v.at(cols, "end") }], {}, null);
    } else {
      v.draw(v.primary, [
        { text: name, ...v.at(0, "start") },
        { text: qty, ...v.at(c.name + c.qty, "end") },
        { text: amt, ...v.at(cols, "end") }
      ], {}, english);
    }
  };
  const sub = (text, amt, indent = 2) => {
    if (!v.drawn) {
      d.lines(subRow(cols, text, amt, indent));
      return;
    }
    const english = subRow(cols, text, amt, indent)[0] ?? "";
    if (amt) v.draw(v.primary, [{ text, ...v.at(indent, "start") }, { text: amt, ...v.at(cols, "end") }], {}, english);
    else v.drawStart(text, {}, english, indent);
  };
  order.lines.forEach((line, i) => {
    const measured = isMeasured(line);
    totalQty += measured ? 1 : line.quantity;
    if (lastHadSubLines) d.blank();
    const deltas = line.units.reduce((a, u) => a + u.priceDelta * u.quantity, 0);
    const baseNet = tax.lineNets[i] - netOf(deltas * line.quantity, business.vatRate, business.ctlRate);
    const { name, hidden, moved } = receiptHeading(line);
    const qty = measured ? "1" : String(line.quantity);
    if (!v.drawn) d.lines(itemRow(cols, name, qty, formatCents(baseNet)));
    else drawnItem(name, qty, formatCents(baseNet), itemRow(cols, name, qty, formatCents(baseNet))[0] ?? "");
    glossNames(v, name, (g) => receiptHeading(lineIn(line, g)).name, 0);
    const shown = (u, from = u) => moved.has(from) ? { ...u, attributes: [] } : u;
    const visible = visibleUnits(line, ctx).filter((u) => !hidden.has(u));
    const twin = (g, u) => shown(lineIn(line, g).units[line.units.indexOf(u)] ?? u, u);
    const before = d.length;
    if (measured) sub(measureRow(line), void 0, 2);
    const plain = [];
    const withChoice = (u) => `${u.name}  ${describeAttributes(u)}`;
    for (const raw of visible) {
      const u = shown(raw);
      const attrs = describeAttributes(u);
      const delta = u.priceDelta * u.quantity;
      if (!attrs && delta === 0) {
        plain.push(raw);
        continue;
      }
      if (attrs) {
        sub(withChoice(u), void 0, 2);
        glossNames(v, withChoice(u), (g) => withChoice(twin(g, raw)), 2);
      }
      if (delta !== 0 && station.showOptionPrices) {
        const net = netOf(delta * line.quantity, business.vatRate, business.ctlRate);
        sub(u.name, formatCents(net), 2);
      } else if (delta !== 0) {
        sub(u.name, void 0, 2);
      }
      if (delta !== 0) glossNames(v, u.name, (g) => twin(g, raw).name, 2);
    }
    if (plain.length) {
      const names = plain.map((u) => u.name).join(", ");
      sub(names, void 0, 2);
      glossNames(v, names, (g) => plain.map((u) => twin(g, u).name).join(", "), 2);
    }
    for (const ln of noteRows(line.note)) sub(`** ${ln}`, void 0, 2);
    lastHadSubLines = d.length > before;
  });
  d.line(rule(cols));
  v.pair("receipt.totalQty", void 0, String(totalQty));
  let manualNet = tax.discount;
  if (tax.discount > 0 && order.offers?.length) {
    for (const o of order.offers) {
      const net = Math.min(manualNet, netOf(o.amount, business.vatRate, business.ctlRate));
      if (net <= 0) continue;
      manualNet -= net;
      v.pairLabel(`${o.name.slice(0, Math.max(8, cols - 14))}:`, `-${formatCents(net)}`);
    }
  }
  if (manualNet > 0) v.pair("receipt.discount", void 0, `-${formatCents(manualNet)}`);
  v.pair("receipt.subtotal", void 0, formatCents(tax.subtotal));
  minorRule();
  if (business.ctlRate > 0 || tax.ctl !== 0) v.pair("receipt.ctl", { rate: rate(business.ctlRate) }, formatCents(tax.ctl));
  v.pair("receipt.vat", { rate: rate(business.vatRate) }, formatCents(tax.vat));
  minorRule();
  if (tax.roundOff !== 0) v.pair("receipt.roundOff", void 0, formatCents(tax.roundOff));
  if (full || tip > 0 || deliveryFee > 0) v.pair("receipt.total", void 0, formatCents(tax.total), { bold: true });
  if (tip > 0) v.pair("receipt.tip", void 0, formatCents(tip));
  if (deliveryFee > 0) v.pair("receipt.deliveryFee", void 0, formatCents(deliveryFee));
  else if (order.deliveryFree && order.orderType === "delivery") v.pair("receipt.delivery", void 0, v.say("receipt.free"));
  d.line(rule(cols));
  v.text("receipt.pay", { amount: `${business.currencyCode} ${formatCents(tax.total + tip + deliveryFee)}` }, { size: "tall", bold: true });
  minorRule();
  if (full && business.tillNumber?.trim()) {
    const label = `${sanitize(business.tillLabel ?? "").trim().toUpperCase() || "BUY GOODS"}:`;
    const raw = sanitize(business.tillNumber).trim();
    const cut = raw.indexOf(", Account ");
    const number = cut > 0 ? raw.slice(0, cut).trim() : raw;
    const account = cut > 0 ? raw.slice(cut + ", Account ".length).trim() : "";
    for (const t of [label, number]) d.lines(wrap(t, cols), { align: "center", size: "tall", bold: true });
    if (account) {
      if (!v.drawn) d.lines(wrap(v.say("receipt.account", { account }), cols), { align: "center" });
      else v.draw(
        v.primary,
        [{ text: v.say("receipt.account", { account }), x: 0.5, anchor: "center" }],
        {},
        v.english("receipt.account", { account }),
        "center"
      );
    }
    d.line(rule(cols));
  }
  for (const leg of order.payments) {
    const upper = leg.label.toUpperCase();
    const key = upper === PRINT_WORDS_EN["receipt.payCash"] ? "receipt.payCash" : upper === PRINT_WORDS_EN["receipt.payCard"] ? "receipt.payCard" : null;
    if (key) v.pair(key, void 0, formatCents(leg.amount));
    else v.pairLabel(upper, formatCents(leg.amount));
  }
  if (order.changeGiven > 0) {
    v.pair("receipt.change", void 0, formatCents(order.changeGiven));
  }
  if (!full && business.tillNumber) {
    const payLine = `${business.tillLabel ?? "Buy Goods"}: ${business.tillNumber}`;
    const cut = payLine.indexOf(", Account ");
    if (v.drawn) v.drawStart(payLine, {}, payLine);
    else if (payLine.length > cols && cut > 0) {
      d.line(payLine.slice(0, cut));
      d.line(payLine.slice(cut + 2));
    } else d.line(payLine);
  }
  d.line(rule(cols));
  if (business.thankYouMessage) {
    d.lines(wrapAuthored(business.thankYouMessage, cols).map((l) => center(cols, l)));
  }
  if (business.deliveryMessage) {
    d.lines(wrapAuthored(business.deliveryMessage, cols).map((l) => center(cols, l)));
  }
  if (full && (business.thankYouMessage || business.deliveryMessage)) d.line(rule(cols));
  if (business.closingMessage !== void 0) {
    const closing = business.closingMessage;
    if (!ownerAlreadySays(closing, business.thankYouMessage, business.deliveryMessage)) {
      d.lines(wrap(closing, cols).map((l) => center(cols, l)));
    }
  } else if (!ownerAlreadySays(v.english("receipt.thankYou"), business.thankYouMessage, business.deliveryMessage) && !ownerAlreadySays(v.say("receipt.thankYou"), business.thankYouMessage, business.deliveryMessage)) {
    v.text("receipt.thankYou", void 0, void 0, (s) => wrap(s, cols).map((l) => center(cols, l)));
  }
  if (business.vatRate > 0) {
    v.centred("receipt.taxOnRequest");
  }
  if (business.footerCredit) d.line(center(cols, business.footerCredit));
  return d.build();
}
function ownerAlreadySays(line, ...boxes) {
  const norm = (s) => sanitize(s).trim().toLowerCase();
  const want = norm(line);
  if (!want) return false;
  return boxes.some((box) => !!box && box.split(/\r?\n/).some((l) => norm(l) === want));
}
function hasPrintableContent(ctx) {
  const { order, station } = ctx;
  if (station.kind === "receipt") return true;
  if (station.includeUnits === "none") return order.lines.length > 0;
  return order.lines.some((line) => lineEarnsPlace(line, visibleUnits(line, ctx), station));
}
function renderTicket(ctx) {
  return ctx.station.kind === "receipt" ? renderReceipt(ctx) : renderProduction(ctx);
}

// shared/printing/src/shiftReport.ts
var METHOD_LABELS = {
  mpesa: "M-PESA",
  glovo: "GLOVO"
};
function stamp(d) {
  const day = String(d.getDate()).padStart(2, "0");
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${day} ${mon}, ${hh}:${mm}`;
}
function renderShiftReport(r, paperWidthMm) {
  const cols = columnsFor(paperWidthMm);
  const d = new DocBuilder(cols);
  const money = (c) => `${r.currencyCode} ${formatCents(c ?? 0)}`;
  const isClosed = r.status === "closed" || r.status === "closed_unreconciled";
  if (r.cashierCopy) return renderCashierCopy(r, r.cashierCopy, cols, d, money);
  if (r.logoRaster) d.image(r.logoRaster, "center");
  d.line(center(cols, r.businessName.toUpperCase()), { size: "tall", bold: true });
  d.line(center(cols, isClosed ? "Z-REPORT (SHIFT CLOSE)" : "SHIFT REPORT (LIVE)"), { bold: true });
  if (r.branchName) d.line(center(cols, r.branchName));
  d.line(center(cols, `Printed ${stamp(r.printedAt)}`));
  d.line(rule(cols));
  d.line(pair(cols, "Cashier", r.cashierName));
  d.line(pair(cols, "Shift", r.shiftRef));
  d.line(pair(cols, "Opened", stamp(r.openedAt)));
  d.line(pair(cols, "Closed", r.closedAt ? stamp(r.closedAt) : "\u2014"));
  d.line(pair(cols, "Status", r.status.toUpperCase()));
  d.line(rule(cols));
  d.line("SALES BY METHOD", { bold: true });
  if (r.byMethod.length === 0) {
    d.line("No sales this shift");
  } else {
    for (const m of r.byMethod) {
      const label = METHOD_LABELS[m.method] ?? m.method.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      d.line(pair(cols, `${label} (${m.orders})`, money(m.amount)));
    }
  }
  d.line(rule(cols));
  if (r.byCashier && r.byCashier.length > 0) {
    d.line("SALES BY CASHIER", { bold: true });
    for (const c of r.byCashier) {
      d.line(pair(cols, `${c.name} (${c.orders})`, money(c.sales)), { bold: true });
      for (const m of c.byMethod) {
        const label = METHOD_LABELS[m.method] ?? m.method.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
        d.line(pair(cols, `  ${label}`, money(m.amount)));
      }
    }
    d.line(rule(cols));
  }
  d.line(pair(cols, "Orders", String(r.orderCount)));
  d.line(pair(cols, "Gross sales", money(r.grossSales)));
  if (r.refunds != null && r.refunds > 0) {
    d.line(pair(cols, "- Refunds", money(r.refunds)));
    d.line(pair(cols, "= Net sales", money(r.netSales ?? r.grossSales - r.refunds)));
  }
  if (r.vat != null) d.line(pair(cols, "incl. VAT", money(r.vat)));
  if (r.ctl != null) d.line(pair(cols, "incl. CTL", money(r.ctl)));
  if (r.tips != null && r.tips > 0) d.line(pair(cols, "Tips (in payments)", money(r.tips)));
  if (r.deliveryFees != null && r.deliveryFees > 0) d.line(pair(cols, "Delivery fees (in payments)", money(r.deliveryFees)));
  if (r.freeDeliveries != null && r.freeDeliveries > 0) d.line(pair(cols, "Free deliveries (shop paid)", money(r.freeDeliveries)));
  d.line(pair(cols, "Voids", String(r.voidCount)));
  d.line(rule(cols));
  d.line("CASH RECONCILIATION", { bold: true });
  d.line(pair(cols, "Opening float", money(r.openingFloat)));
  d.line(pair(cols, "+ Cash sales", money(r.cashSales)));
  d.line(pair(cols, "+ Float in", money(r.floatIn)));
  d.line(pair(cols, "- Float out", money(r.floatOut)));
  if (r.riderPayouts != null && r.riderPayouts > 0) d.line(pair(cols, "- Paid to riders", money(r.riderPayouts)));
  if (r.expenses != null) d.line(pair(cols, "- Expenses", money(r.expenses)));
  if (r.siblingCash != null) d.line(pair(cols, "+ Web shift, this POS", money(r.siblingCash)));
  d.line(pair(cols, "= Expected cash", money(r.expectedCash)), { bold: true });
  if (isClosed) {
    d.line(pair(cols, "Counted cash", money(r.countedCash)));
    if (r.variance != null) {
      const label = r.variance === 0 ? "Variance" : r.variance > 0 ? "Variance (over)" : "Variance (short)";
      d.line(pair(cols, label, money(r.variance)), { size: "tall", bold: true });
    }
  }
  if (r.riders && r.riders.length) {
    d.line(rule(cols));
    d.line("RIDERS", { bold: true });
    for (const x of r.riders) {
      d.line(pair(cols, `${x.rider} (${x.deliveries})`, money(x.feesPaid + x.freeFees)));
      if (x.freeCount > 0) d.line(pair(cols, `  incl. ${x.freeCount} free (shop paid)`, money(x.freeFees)));
    }
  }
  if (r.otherExpenses && r.otherExpenses.length) {
    d.line(rule(cols));
    d.line("EXPENSES NOT FROM THE DRAWER", { bold: true });
    for (const e of r.otherExpenses) {
      const label = METHOD_LABELS[e.method] ?? e.method.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      d.line(pair(cols, `- ${label}`, money(e.amount)));
    }
  }
  if (r.expenseLines && r.expenseLines.length) {
    d.line(rule(cols));
    d.line(`EXPENSES (${r.expenseLines.length})`, { bold: true });
    for (const e of r.expenseLines) {
      const amt = money(e.amount);
      if (e.description.length + amt.length + 1 <= cols) d.line(pair(cols, e.description, amt));
      else {
        d.lines(wrap(e.description, cols));
        d.line(" ".repeat(Math.max(0, cols - amt.length)) + amt);
      }
    }
  }
  if (r.payoutLines && r.payoutLines.length) {
    d.line(rule(cols));
    d.line(`PAY-OUTS (${r.payoutLines.length})`, { bold: true });
    for (const e of r.payoutLines) {
      const amt = money(e.amount);
      if (e.description.length + amt.length + 1 <= cols) d.line(pair(cols, e.description, amt));
      else {
        d.lines(wrap(e.description, cols));
        d.line(" ".repeat(Math.max(0, cols - amt.length)) + amt);
      }
    }
  }
  if (r.kitchenVoids && r.kitchenVoids.lines.length) {
    d.line(rule(cols));
    d.line(`KITCHEN VOIDS (${r.kitchenVoids.lines.length})`, { bold: true });
    for (const e of r.kitchenVoids.lines) {
      const amt = money(e.amount);
      if (e.description.length + amt.length + 1 <= cols) d.line(pair(cols, e.description, amt));
      else {
        d.lines(wrap(e.description, cols));
        d.line(" ".repeat(Math.max(0, cols - amt.length)) + amt);
      }
    }
    d.line(pair(cols, "Total voided", money(r.kitchenVoids.total)), { bold: true });
    if (r.kitchenVoids.madeTotal > 0) d.line(pair(cols, "Of which already made", money(r.kitchenVoids.madeTotal)));
  }
  if (r.backupNote && r.backupNote.trim()) {
    d.line(rule(cols));
    d.lines(wrap(r.backupNote.trim(), cols), { bold: true });
  }
  if (r.confirmLines && r.confirmLines.length) {
    d.line(rule(cols));
    const [head, ...rest] = r.confirmLines;
    d.lines(wrap(head, cols), { bold: true });
    for (const l of rest) d.lines(wrap(l, cols));
  }
  if (isClosed && r.notes && r.notes.trim()) {
    d.line(rule(cols));
    d.line("NOTES", { bold: true });
    for (const line of r.notes.split(/\r?\n/)) {
      if (!line.trim()) {
        d.blank();
        continue;
      }
      d.lines(wrap(line.trim(), cols));
    }
  }
  d.line(rule(cols));
  d.line(center(cols, r.footerCredit ?? "Powered by ZapTill"));
  return d.build();
}
var methodLabel = (m) => METHOD_LABELS[m] ?? m.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
function amountLine(d, cols, description, amt) {
  if (description.length + amt.length + 1 <= cols) d.line(pair(cols, description, amt));
  else {
    d.lines(wrap(description, cols));
    d.line(" ".repeat(Math.max(0, cols - amt.length)) + amt);
  }
}
function renderCashierCopy(r, copy, cols, d, money) {
  if (r.logoRaster) d.image(r.logoRaster, "center");
  d.line(center(cols, r.businessName.toUpperCase()), { size: "tall", bold: true });
  d.line(center(cols, "SHIFT CLOSE - CASHIER COPY"), { bold: true });
  if (r.branchName) d.line(center(cols, r.branchName));
  d.line(center(cols, `Printed ${stamp(r.printedAt)}`));
  d.line(rule(cols));
  d.line(pair(cols, "Cashier", r.cashierName));
  d.line(pair(cols, "Shift", r.shiftRef));
  d.line(pair(cols, "Opened", stamp(r.openedAt)));
  d.line(pair(cols, "Closed", r.closedAt ? stamp(r.closedAt) : "\u2014"));
  d.line(rule(cols));
  d.line("YOUR COUNT", { bold: true });
  let total = 0;
  for (const m of copy.declared) {
    total += m.amount;
    d.line(pair(cols, methodLabel(m.method), money(m.amount)));
  }
  d.line(pair(cols, "Total declared", money(total)), { bold: true });
  if (r.expenseLines && r.expenseLines.length) {
    d.line(rule(cols));
    d.line(`EXPENSES (${r.expenseLines.length})`, { bold: true });
    for (const e of r.expenseLines) amountLine(d, cols, e.description, money(e.amount));
  }
  if (r.payoutLines && r.payoutLines.length) {
    d.line(rule(cols));
    d.line(`PAY-OUTS (${r.payoutLines.length})`, { bold: true });
    for (const e of r.payoutLines) amountLine(d, cols, e.description, money(e.amount));
  }
  if (r.kitchenVoids && r.kitchenVoids.lines.length) {
    d.line(rule(cols));
    d.line(`KITCHEN VOIDS (${r.kitchenVoids.lines.length})`, { bold: true });
    for (const e of r.kitchenVoids.lines) amountLine(d, cols, e.description, money(e.amount));
  }
  if (r.backupNote && r.backupNote.trim()) {
    d.line(rule(cols));
    d.lines(wrap(r.backupNote.trim(), cols), { bold: true });
  }
  d.line(rule(cols));
  d.lines(wrap("AWAITING MANAGER CHECK - a manager counts and confirms this shift.", cols), { bold: true });
  d.blank();
  d.line("Cashier sign: ____________________");
  d.line(rule(cols));
  d.line(center(cols, r.footerCredit ?? "Powered by ZapTill"));
  return d.build();
}

// shared/printing/src/escpos.ts
var ESC = 27;
var GS = 29;
var INIT = [ESC, 64];
var CODEPAGE_CP437 = [ESC, 116, 0];
var LINE_SPACING_DEFAULT = [ESC, 50];
var lineSpacingDots = (n) => [ESC, 51, Math.max(0, Math.min(255, Math.round(n)))];
var FONT_A = [ESC, 77, 0];
var FONT_B = [ESC, 77, 1];
var ALIGN = { left: 0, center: 1, right: 2 };
function sizeByte(size) {
  switch (size) {
    case "normal":
      return 0;
    case "tall":
      return 1;
    case "wide":
      return 16;
    case "large":
      return 17;
  }
}
function scriptFallback(b) {
  return { kind: "text", text: b.fallback ?? "", align: b.fallbackAlign, size: b.size, bold: b.bold };
}
function toEscPos(doc, opts = {}) {
  const out = [];
  const push = (...bytes) => out.push(...bytes);
  const text = (s) => {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      out.push(c > 126 || c < 32 ? 63 : c);
    }
  };
  const compact = doc.lineSpacing;
  push(...INIT, ...CODEPAGE_CP437, ...compact === void 0 ? LINE_SPACING_DEFAULT : lineSpacingDots(compact));
  if (doc.font === "B") push(...FONT_B);
  let curSpacing = compact === void 0 ? -1 : compact;
  let curAlign = -1;
  let curSize = -1;
  let curBold = -1;
  for (const raw of doc.blocks) {
    if (raw.kind === "script" && raw.fallback === null) continue;
    const block = raw.kind === "script" ? scriptFallback(raw) : raw;
    switch (block.kind) {
      case "text": {
        const b = block;
        const a = ALIGN[b.align];
        if (a !== curAlign) {
          push(ESC, 97, a);
          curAlign = a;
        }
        const s = sizeByte(b.size);
        if (s !== curSize) {
          push(GS, 33, s);
          curSize = s;
        }
        const bold = b.bold ? 1 : 0;
        if (bold !== curBold) {
          push(ESC, 69, bold);
          curBold = bold;
        }
        if (compact !== void 0) {
          const want = b.size === "tall" || b.size === "large" ? -1 : compact;
          if (want !== curSpacing) {
            push(...want === -1 ? LINE_SPACING_DEFAULT : lineSpacingDots(want));
            curSpacing = want;
          }
        }
        text(b.text);
        push(10);
        break;
      }
      case "image": {
        const b = block;
        const r = b.raster;
        const rowBytes = bytesPerRow(r.width);
        if (r.width <= 0 || r.width > PRINTER_MAX_DOTS || r.height <= 0 || r.height > 65535 || r.bytes.length !== rowBytes * r.height) break;
        const a = ALIGN[b.align];
        if (a !== curAlign) {
          push(ESC, 97, a);
          curAlign = a;
        }
        push(GS, 118, 48, 0, rowBytes & 255, rowBytes >> 8 & 255, r.height & 255, r.height >> 8 & 255);
        for (let i = 0; i < r.bytes.length; i++) out.push(r.bytes[i]);
        break;
      }
      case "feed":
        push(ESC, 100, Math.max(0, Math.min(255, block.lines)));
        break;
      case "gap":
        push(ESC, 74, Math.max(0, Math.min(255, Math.round(block.dots))));
        break;
      case "drawer":
        push(ESC, 112, 0, 25, 250);
        break;
      case "cut":
        push(GS, 86, 66, 0);
        break;
    }
  }
  push(ESC, 97, 0, GS, 33, 0, ESC, 69, 0);
  if (compact !== void 0) push(...LINE_SPACING_DEFAULT);
  if (doc.font === "B") push(...FONT_A);
  if (opts.openDrawer) push(ESC, 112, 0, 25, 250);
  const feed = opts.cut && doc.cutFeed !== void 0 ? doc.cutFeed : opts.feedBeforeCut;
  if (feed) push(ESC, 100, Math.max(0, Math.min(255, feed)));
  if (opts.cut) push(GS, 86, 66, 0);
  return PrinterBuffer.from(out);
}

// shared/printing/src/scriptRaster.ts
function drawScriptLines(requests, doc) {
  const d = doc || (typeof document !== "undefined" ? document : null);
  if (!d) throw new Error("no canvas to draw on");
  const PX = { normal: 26, wide: 26, tall: 44, large: 48 };
  const FONTS = '"Segoe UI", Tahoma, Arial, "Noto Naskh Arabic", "Noto Sans Arabic", "Droid Arabic Naskh", sans-serif';
  const THRESHOLD = 150;
  const out = [];
  for (const req of requests) {
    const width = Math.max(8, Math.min(576, Math.round(req.widthDots)));
    const px = PX[req.size] || PX.normal;
    const lineH = Math.ceil(px * 1.45);
    const font = (req.bold ? "bold " : "") + px + "px " + FONTS;
    const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
    const dirOf = (text) => RTL.test(text) ? req.dir : "ltr";
    const probe = d.createElement("canvas").getContext("2d");
    probe.font = font;
    probe.direction = req.dir;
    const rows = [];
    if (req.parts.length === 1 && probe.measureText(req.parts[0].text).width > width - 4) {
      const p = req.parts[0];
      let line = "";
      for (const word of p.text.split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (line && probe.measureText(next).width > width - 4) {
          rows.push([{ text: line, x: p.x, anchor: p.anchor }]);
          line = word;
        } else line = next;
      }
      if (line) rows.push([{ text: line, x: p.x, anchor: p.anchor }]);
    } else {
      rows.push(req.parts.map((p) => ({ text: p.text, x: p.x, anchor: p.anchor })));
    }
    const height = Math.max(1, rows.length) * lineH;
    const canvas = d.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#000";
    ctx.font = font;
    ctx.textBaseline = "middle";
    rows.forEach((row, r) => {
      for (const p of row) {
        ctx.direction = dirOf(p.text);
        ctx.textAlign = p.anchor === "center" ? "center" : p.anchor === "right" ? "right" : "left";
        const x = Math.max(2, Math.min(width - 2, p.x * width));
        ctx.fillText(p.text, x, r * lineH + lineH / 2);
      }
    });
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const rowBytes = Math.ceil(width / 8);
    const bytes = new Array(rowBytes * height).fill(0);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const a = rgba[i + 3] / 255;
        const lum = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a);
        if (lum < THRESHOLD) bytes[y * rowBytes + (x >> 3)] |= 128 >> (x & 7);
      }
    }
    out.push({ width, height, bytes });
  }
  return out;
}
var SCRIPT_RASTER_SOURCE = drawScriptLines.toString();
function hasScriptBlocks(doc) {
  return doc.blocks.some((b) => b.kind === "script");
}
function scriptRequests(doc) {
  return doc.blocks.filter((b) => b.kind === "script").map((b) => ({
    parts: b.parts.map((p) => ({ text: p.text, x: p.x, anchor: p.anchor })),
    dir: b.dir,
    lang: b.lang,
    size: b.size,
    bold: b.bold,
    widthDots: b.widthDots
  }));
}
function withScriptRasters(doc, results) {
  const count = doc.blocks.filter((b) => b.kind === "script").length;
  if (!Array.isArray(results) || results.length !== count) throw new Error(`drew ${results?.length ?? 0} of ${count} lines`);
  let i = 0;
  const blocks = doc.blocks.map((b) => {
    if (b.kind !== "script") return b;
    const r = results[i++];
    if (!r || !(r.width > 0) || !(r.height > 0) || !Array.isArray(r.bytes) || r.bytes.length !== bytesPerRow(r.width) * r.height) {
      throw new Error(`line ${i} drew a malformed image`);
    }
    return { kind: "image", raster: { width: r.width, height: r.height, bytes: Uint8Array.from(r.bytes) }, align: "left" };
  });
  return { ...doc, blocks };
}
function rasterizeScriptsSync(doc, draw = (reqs) => drawScriptLines(reqs)) {
  if (!hasScriptBlocks(doc)) return doc;
  return withScriptRasters(doc, draw(scriptRequests(doc)));
}

// shared/printing/src/routing.ts
var toCents = (v) => Math.round((Number(v) || 0) * 100);
function secondField(field, raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  return s ? { [field]: s } : {};
}
function idsByKind(stations) {
  return {
    kitchen: stations.filter((s) => s.kind === "kitchen").map((s) => s.id),
    dispatch: stations.filter((s) => s.kind === "dispatch").map((s) => s.id)
  };
}
function stationsForCategory(categoryId, ids, routing) {
  const all = [...ids.kitchen, ...ids.dispatch];
  if (!categoryId) return ids.dispatch;
  const configured = (routing.byCategory[categoryId] ?? []).filter((id) => all.includes(id));
  if (configured.length) return configured;
  return routing.kitchenCategories.has(categoryId) ? ids.kitchen : ids.dispatch;
}
function describeFromText(text) {
  if (!text) return [];
  const raw = text.trim();
  if (!raw || raw.length > 200) return [];
  const SEPARATORS = [/\r?\n/, /\s*[•·]\s*/, /\s+\+\s+/, /\s*,\s*/, /\s*\/\s*/];
  for (const sep of SEPARATORS) {
    const parts = raw.split(sep).map((t) => t.trim()).filter(Boolean);
    if (parts.length < 2) continue;
    if (parts.length > 12) continue;
    const looksLikeItems = parts.every((t) => t.length <= 40 && t.split(/\s+/).length <= 6 && !/[.;:!?]$/.test(t));
    if (!looksLikeItems) continue;
    return parts;
  }
  return [];
}
function isExcludedFromKitchen(name, exclusions) {
  if (!name) return false;
  const hay = name.toLowerCase();
  return exclusions.some((term) => {
    const t = term.trim().toLowerCase();
    if (!t) return false;
    const esc = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, "i").test(hay);
  });
}
var KITCHEN_DRINK_TERMS = [
  "soda",
  "sodas",
  "soft drink",
  "soft drinks",
  "drink",
  "drinks",
  "juice",
  "juices",
  "water",
  "coke",
  "fanta",
  "sprite",
  "krest",
  "stoney",
  "minute maid"
];
function kitchenExclusionTerms(ownerTerms = []) {
  return [...KITCHEN_DRINK_TERMS, ...ownerTerms];
}
function isStandaloneSauce(name) {
  const n = String(name ?? "").trim();
  if (!/(^|[^a-z0-9])(sauces?|dips?)$/i.test(n)) return false;
  return !/(^|[^a-z0-9])(in|with)([^a-z0-9])/i.test(n);
}
function stripKitchenIfExcluded(name, stationIds, ids, terms) {
  return isExcludedFromKitchen(name, terms) || isStandaloneSauce(name) ? stationIds.filter((id) => !ids.kitchen.includes(id)) : stationIds;
}
function toUnits(line, ids, lineStationIds, routing) {
  const lineProductId = line.product.id;
  const lineName = line.product.name;
  const units = [];
  for (const c of line.comboComponents ?? []) {
    units.push({
      productId: c.name,
      name: c.name,
      ...secondField("nameSecond", c.name_second),
      quantity: c.quantity,
      portions: 1,
      priceDelta: 0,
      chosen: false,
      attributes: [],
      stationIds: c.category_id ? stationsForCategory(c.category_id, ids, routing) : c.is_kitchen ? ids.kitchen : ids.dispatch
    });
  }
  const realComponents = units.length;
  if (units.length === 0) {
    for (const part of describeFromText(line.product.description)) {
      units.push({
        productId: part,
        name: part,
        quantity: 1,
        portions: 1,
        priceDelta: 0,
        chosen: false,
        attributes: [],
        stationIds: lineStationIds
      });
    }
  }
  const attrs = (line.selectedVariants ?? []).filter((v) => v.optionName).map((v) => ({
    group: v.groupName ?? "",
    option: v.optionName,
    ...secondField("optionSecond", v.optionNameSecond),
    count: 1,
    priceDelta: 0
  }));
  if (attrs.length) {
    if (realComponents) {
      units[0].attributes = attrs;
      units[0].chosen = true;
    } else {
      units.push({
        productId: lineProductId,
        name: lineName,
        ...secondField("nameSecond", line.product.name_second),
        quantity: 1,
        portions: 1,
        priceDelta: 0,
        chosen: true,
        attributes: attrs,
        stationIds: lineStationIds
      });
    }
  }
  const modifierStationIds = [...lineStationIds, ...ids.dispatch.filter((id) => !lineStationIds.includes(id))];
  for (const m of line.selectedModifiers ?? []) {
    const modName = (m.name ?? m.optionName ?? "").trim();
    if (!modName) continue;
    units.push({
      productId: modName,
      name: modName,
      ...secondField("nameSecond", m.optionNameSecond),
      quantity: 1,
      portions: 1,
      priceDelta: toCents(m.price ?? 0),
      chosen: true,
      attributes: [],
      stationIds: modifierStationIds,
      modifier: true
    });
  }
  return units;
}

// scripts/escpos-renderer/entry.ts
var withDate = (order) => ({ ...order, soldAt: order.soldAt ? new Date(order.soldAt) : /* @__PURE__ */ new Date() });
function emit(station, order, business, reprint, proforma, voided, moved) {
  const { languages, ...biz } = business ?? {};
  const ctx = {
    order: withDate(order),
    business: biz,
    station,
    reprint,
    proforma,
    voided: voided ? { at: /* @__PURE__ */ new Date(), by: String(voided.by ?? ""), reason: voided.reason } : void 0,
    moved: moved ? { from: String(moved.from ?? "") } : void 0
  };
  let doc = renderTicket({ ...ctx, languages });
  try {
    doc = rasterizeScriptsSync(doc);
  } catch (err) {
    console.error("[print] second-language lines could not be drawn \u2014 printing in English:", err);
    doc = renderTicket(ctx);
  }
  return toEscPos(doc, {
    cut: station.cutPaper,
    feedBeforeCut: station.feedBeforeCut,
    openDrawer: station.openCashDrawer
  });
}
var receiptStation = (paperWidthMm) => ({
  id: "web-receipt",
  name: "Receipt",
  kind: "receipt",
  paperWidthMm,
  includeUnits: "all",
  showPrices: true,
  showUnchangedUnits: true,
  showOptionPrices: false,
  emphasizeParent: false,
  aggregateUnits: false,
  showFooterCount: false,
  attributeStyle: "inline-when-simple",
  openCashDrawer: true,
  cutPaper: true,
  feedBeforeCut: 3
});
function renderReceiptEscPos(order, business, paperWidth, reprint) {
  return emit(receiptStation(paperWidth), order, business, reprint);
}
var renderEscPos = renderReceiptEscPos;
function stationConfigForType(type, id, paperWidthMm) {
  const common = { id, paperWidthMm, aggregateUnits: false, feedBeforeCut: 3, cutPaper: true };
  if (type === "receipt")
    return {
      ...common,
      name: "Receipt",
      kind: "receipt",
      includeUnits: "all",
      showPrices: true,
      showUnchangedUnits: true,
      showOptionPrices: false,
      emphasizeParent: false,
      showFooterCount: false,
      attributeStyle: "inline-when-simple",
      openCashDrawer: false
    };
  if (type === "expeditor")
    return {
      ...common,
      name: "Dispatch",
      kind: "dispatch",
      includeUnits: "all",
      showPrices: false,
      showUnchangedUnits: true,
      showOptionPrices: false,
      emphasizeParent: false,
      showFooterCount: true,
      attributeStyle: "inline-when-simple",
      openCashDrawer: false
    };
  const routed = type === "kitchen" || type === "bar";
  return {
    ...common,
    name: "Kitchen",
    kind: "kitchen",
    includeUnits: routed ? "routed" : "all",
    showPrices: false,
    showUnchangedUnits: true,
    showOptionPrices: false,
    emphasizeParent: false,
    // A557: as dispatch
    showFooterCount: true,
    attributeStyle: "always-sublines",
    openCashDrawer: false
  };
}
function renderStationEscPos(order, business, station) {
  return emit(
    stationConfigForType(station.type, station.id, station.paperWidthMm),
    order,
    business,
    void 0,
    station.proforma,
    station.voided,
    station.moved
  );
}
function stationHasContent(order, business, station) {
  const cfg = stationConfigForType(station.type, station.id, station.paperWidthMm);
  return hasPrintableContent({ order: withDate(order), business, station: cfg });
}
function renderShiftReportEscPos(data, paperWidthMm) {
  return toEscPos(renderShiftReport(data, paperWidthMm), { cut: true, feedBeforeCut: 3, openDrawer: false });
}
export {
  RECEIPT_LOGO_MAX_HEIGHT,
  RECEIPT_LOGO_MAX_WIDTH,
  RECEIPT_LOGO_PRINT_MAX_HEIGHT,
  fitMonoRaster,
  idsByKind,
  isExcludedFromKitchen,
  kitchenExclusionTerms,
  monoRasterFromRGBA,
  monoRasterFromString,
  monoRasterToAscii,
  monoRasterToString,
  renderEscPos,
  renderReceiptEscPos,
  renderShiftReportEscPos,
  renderStationEscPos,
  stationHasContent,
  stationsForCategory,
  stripKitchenIfExcluded,
  toUnits
};
