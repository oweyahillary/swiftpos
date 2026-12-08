// Generate a standalone thermal-slip HTML from the real slips.generated.json (reuses Receipt.astro's look).
// node make-slip.cjs <kind> <paper> <outHtml>   e.g. close 80 slip-zreport.html
const fs = require('fs');
const slips = require('C:/swiftpos/pos/apps/website/src/lib/slips.generated.json');
const DEMO = 'file:///C:/swiftpos/pos/apps/website/public/demo-brands/';
const [kind, paper = '80', out] = process.argv.slice(2);
const slip = slips[kind + paper];
if (!slip) { console.error('no slip', kind + paper); process.exit(1); }
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rows = slip.lines.map((l) => {
  if (l.logo) return `<img class="ln-logo" src="${DEMO}${l.logo}-receipt.png" style="width:${((l.w || 384) / (slip.cols === 48 ? 576 : 384)) * 100}%">`;
  const cls = ['ln'];
  if (l.s) cls.push('ln--' + l.s);
  if (l.b) cls.push('ln--b');
  if (/^-+$/.test(l.t)) cls.push('ln--rule');
  if (/short\)/.test(l.t)) cls.push('ln--short');
  return `<span class="${cls.join(' ')}">${esc(l.t || ' ')}</span>`;
}).join('\n      ');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  :root{--thermal:#f7f4ec;--thermal-ink:#17191b;--font-receipt:ui-monospace,'Consolas','DejaVu Sans Mono','Menlo',monospace;
    --shadow-object:0 36px 70px -24px rgba(5,20,22,.55),0 10px 22px -14px rgba(5,20,22,.4);--short:#c0392b;}
  html,body{margin:0;background:transparent;}
  .stage{display:inline-block;padding:90px;}
  .slip-wrap{display:inline-block;font-family:var(--font-receipt);}
  .printer{position:relative;z-index:2;height:2.9rem;margin:0 -0.7rem;border-radius:18px 18px 9px 9px;
    background:linear-gradient(180deg,#34484b 0%,#1a2a2c 55%,#0f1b1c 100%);box-shadow:0 14px 24px -14px rgba(6,26,29,.7),inset 0 1px 0 rgba(255,255,255,.09);}
  .printer__mouth{position:absolute;left:.7rem;right:.7rem;bottom:.5rem;height:7px;border-radius:4px;background:#030809;box-shadow:inset 0 1px 2px #000,0 1px 0 rgba(255,255,255,.07);}
  .printer__led{position:absolute;top:.8rem;right:1.3rem;width:8px;height:8px;border-radius:50%;background:#3fbfae;box-shadow:0 0 8px rgba(63,191,174,.75);}
  .slip-feed{position:relative;z-index:1;overflow:hidden;margin:calc(-0.5rem - 3px) -14px 0;padding:0 14px 30px;}
  .slip-feed::before{content:'';position:absolute;z-index:1;left:14px;right:14px;top:0;height:14px;background:linear-gradient(rgba(6,26,29,.3),rgba(6,26,29,0));pointer-events:none;}
  .slip{--tooth:9px;position:relative;background:var(--thermal);color:var(--thermal-ink);font-family:var(--font-receipt);font-size:16px;line-height:1.42;
    padding:1.3rem 1.3rem 1.9rem;box-shadow:var(--shadow-object);
    -webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(2*var(--tooth)) 51% repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - var(--tooth) + 1px) no-repeat;
    mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(2*var(--tooth)) 51% repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - var(--tooth) + 1px) no-repeat;}
  .ln{display:block;white-space:pre;overflow:hidden;letter-spacing:.2px;}
  .ln--b{font-weight:700;}
  .ln--rule{color:transparent;height:1.42em;background:linear-gradient(90deg,#9aa3a5 50%,transparent 0) 0 50%/7px 1px repeat-x;}
  .ln--tall{display:block;transform:scaleY(2);transform-origin:0 0;margin-bottom:1.42em;font-weight:800;}
  .ln--large{font-size:2em;line-height:1.42;}
  .ln--wide{font-size:2em;transform:scaleY(.5);transform-origin:0 0;margin-bottom:-.71em;}
  .ln--short{color:var(--short);}
  .ln-logo{display:block;height:auto;margin:.2rem auto .5rem;image-rendering:pixelated;mix-blend-mode:multiply;}
</style></head><body>
<div class="stage"><div class="slip-wrap">
  <div class="printer"><span class="printer__led"></span><span class="printer__mouth"></span></div>
  <div class="slip-feed"><div class="slip slip--${kind}">
      ${rows}
  </div></div>
</div></div>
</body></html>`;
fs.writeFileSync(out, html);
console.log('wrote', out, '(' + slip.lines.length + ' lines, ' + slip.cols + ' cols)');
