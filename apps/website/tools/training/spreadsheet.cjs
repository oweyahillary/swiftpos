// The spreadsheet an import lesson uploads, drawn as it looks open in a spreadsheet program: the file name on top, column
// letters and row numbers, the column names in row 1, the rows under it and, for a workbook, its tabs at the bottom. It
// reads the real sample file (a .csv, or an .xlsx through the web app's own SheetJS), so the film shows exactly what the
// lesson uploads. capture.cjs opens it for a lesson segment with { sheet: <file> }; the steps then point at
//   [data-col="<column name>"]   one column, from its name in row 1 down to the last filled row
//   [data-row="<n>"]             one row (n as the row numbers on the left show it: 1 = the column names)
//   [data-part="tabs"|"file"]    the workbook's tabs, the file name
//   [data-part="sheet"]          every filled cell
const fs = require('fs'); const path = require('path');

// A CSV as Excel reads one: quoted cells may hold commas, "" is a quote, a BOM is dropped.
function readCsv(text) {
  const src = text.replace(/^﻿/, ''); const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

// { name, tabs: [{ name, rows }], active } from the file.
function read(file) {
  const name = path.basename(file);
  if (/\.csv$/i.test(file)) return { name, tabs: [{ name: name.replace(/\.csv$/i, ''), rows: readCsv(fs.readFileSync(file, 'utf8')) }], active: 0 };
  const XLSX = require(path.resolve(__dirname, '../../../dashboard/node_modules/xlsx'));
  const wb = XLSX.readFile(file);
  return { name, tabs: wb.SheetNames.map((s) => ({ name: s, rows: XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, defval: '' }) })), active: 0 };
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letter = (i) => String.fromCharCode(65 + i);

function html(file) {
  const W = read(file); const rows = W.tabs[W.active].rows;
  const cols = Math.max(...rows.map((r) => r.length)); const shown = Math.max(cols + 2, 8), lines = Math.max(rows.length + 4, 14);
  const head = rows[0].map(String);
  const num = (v) => typeof v === 'number' || /^\s*-?\d+(\.\d+)?\s*$/.test(String(v));
  let grid = '<tr><th class="corner"></th>' + Array.from({ length: shown }, (_, c) => `<th class="L">${letter(c)}</th>`).join('') + '</tr>';
  for (let r = 0; r < lines; r++) {
    grid += `<tr><th class="N">${r + 1}</th>`;
    for (let c = 0; c < shown; c++) {
      const v = rows[r]?.[c] ?? '';
      const cls = [r === 0 && c < cols ? 'H' : '', r > 0 && num(v) ? 'R' : '', c < cols ? `c${c}` : '', r < rows.length ? `r${r + 1}` : ''].filter(Boolean).join(' ');
      grid += `<td class="${cls}">${esc(v)}</td>`;
    }
    grid += '</tr>';
  }
  const tabs = W.tabs.map((t, i) => `<span class="tab${i === W.active ? ' on' : ''}">${esc(t.name)}</span>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(W.name)}</title><style>
*{box-sizing:border-box;margin:0}
body{width:1280px;height:800px;overflow:hidden;background:#fff;font:19px 'Segoe UI',Arial,sans-serif;color:#1f2328;display:flex;flex-direction:column}
.top{height:50px;background:#1f6f43;color:#fff;display:flex;align-items:center;gap:12px;padding:0 18px;font-size:19px}
.top .doc{width:22px;height:26px;background:#fff;border-radius:3px;position:relative}
.top .doc:after{content:'';position:absolute;left:5px;right:5px;top:8px;height:11px;background:repeating-linear-gradient(#1f6f43 0 2px,transparent 2px 4.5px)}
.top b{font-weight:600}
.bar{height:38px;background:#f3f3f3;border-bottom:1px solid #d6d6d6;display:flex;align-items:center;gap:10px;padding:0 10px;font-size:16px;color:#555}
.bar .ref{width:70px;border:1px solid #cfcfcf;background:#fff;padding:3px 8px}
.bar .fx{flex:1;border:1px solid #cfcfcf;background:#fff;padding:3px 8px;color:#1f2328}
.wrap{flex:1;overflow:hidden;position:relative}
table{border-collapse:collapse;table-layout:auto;width:100%}
th,td{border:1px solid #e1e1e1;height:44px;padding:0 16px;white-space:nowrap;text-align:left;font-weight:400}
th.L,th.N,th.corner{background:#f3f3f3;color:#666;font-size:15px;text-align:center;border-color:#d6d6d6}
th.N{width:52px}
td{min-width:90px}
td.H{font-weight:700;background:#e8f2ec}
td.R{text-align:right;font-variant-numeric:tabular-nums}
.tabs{height:40px;background:#f3f3f3;border-top:1px solid #d6d6d6;display:flex;align-items:flex-end;padding:0 0 0 54px;gap:2px}
.tab{padding:8px 26px;font-size:17px;color:#555}
.tab.on{background:#fff;color:#1f6f43;font-weight:600;border-bottom:3px solid #1f6f43}
.box{position:absolute;pointer-events:none}
</style></head><body>
<div class="top"><span class="doc"></span><b data-part="file">${esc(W.name)}</b></div>
<div class="bar"><span class="ref">A1</span><span class="fx">${esc(head[0])}</span></div>
<div class="wrap"><table>${grid}</table></div>
<div class="tabs" data-part="tabs">${tabs}</div>
<script>
// Boxes over a column, a row and the filled cells, so a step can point at one (a table column is not one element).
const wrap = document.querySelector('.wrap'), at = wrap.getBoundingClientRect();
const over = (cells, attr, val) => { if (!cells.length) return; const a = cells[0].getBoundingClientRect(), z = cells[cells.length - 1].getBoundingClientRect();
  const d = document.createElement('div'); d.className = 'box'; d.setAttribute(attr, val);
  Object.assign(d.style, { left: (a.left - at.left) + 'px', top: (a.top - at.top) + 'px', width: (z.right - a.left) + 'px', height: (z.bottom - a.top) + 'px' });
  wrap.appendChild(d); };
const head = ${JSON.stringify(head)}, rows = ${rows.length};
head.forEach((h, c) => over([...document.querySelectorAll('td.c' + c)].filter((td) => [...td.classList].some((k) => /^r\\d/.test(k))), 'data-col', h));
for (let r = 1; r <= rows; r++) over([...document.querySelectorAll('td.r' + r)].filter((td) => [...td.classList].some((k) => /^c\\d/.test(k))), 'data-row', String(r));
over([...document.querySelectorAll('td.r1.c0'), ...document.querySelectorAll('td.r' + rows + '.c' + (head.length - 1))], 'data-part', 'sheet');
</script></body></html>`;
}

// A page (1280 x 800 like the app's, at the DPR given) showing the file; its own context, closed with p.context().close().
async function openSheet(b, file, { dpr = 2 } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dpr });
  const p = await ctx.newPage(); await p.setContent(html(file), { waitUntil: 'load' }); await p.waitForTimeout(200);
  return p;
}

module.exports = { read, html, openSheet };

if (require.main === module) {   // node spreadsheet.cjs <file> [out.png]: look at one
  (async () => {
    const { chromium } = require('playwright-core');
    const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
    const b = await chromium.launch({ executablePath: exe }); const p = await openSheet(b, path.resolve(process.argv[2]), { dpr: 1 });
    const out = process.argv[3] || 'sheet.png'; await p.screenshot({ path: out }); await b.close(); console.log(out);
  })();
}
