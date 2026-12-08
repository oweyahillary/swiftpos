// The site's own pieces the videos and the Try-the-till demo use, captured as element screenshots from a running copy of
// the website (npm run dev, or npm run preview): the thermal slips (shop receipt, kitchen ticket, fuel receipt) and the
// owner's phone summary. Writes them into STATES next to the till states (clip-*.cjs).
//   STATES=<dir> [SITE=http://localhost:4321] node capture-site.cjs
// Needs playwright-core on NODE_PATH (npm i --no-save playwright-core in apps/website) and Chromium (CHROME).
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const ST = process.env.STATES; if (!ST) { console.error('STATES=<dir> needed'); process.exit(1); }
const SITE = (process.env.SITE || 'http://localhost:4321').replace(/\/$/, '');

// [page, selector, output]. The slips are the 80 mm ones where a page shows one (the fuel slip is only on the page at
// 58 mm, under its animated printer, so the printer's feed is switched off first and the finished slip is captured).
const SHOTS = [
  ['/for/retail', '.slip--shop', 'slip-shop.png'],
  ['/for/restaurants', '.slip--kitchen', 'slip-kitchen.png'],
  ['/for/petrol-stations', '.slip--fuel', 'slip-fuel.png'],
  ['/', '.ps', 'phone-summary.png'],
];

(async () => {
  fs.mkdirSync(ST, { recursive: true });
  const b = await chromium.launch({ executablePath: exe });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  for (const [page, sel, out] of SHOTS) {
    await p.goto(SITE + page, { waitUntil: 'load' });   // not networkidle: the dev server keeps a live-reload socket open
    // A slip alone: a copy of it (with its wrapper, which carries the slip's column count) on an empty, transparent page,
    // so nothing the page draws around or behind it (a hero's tilt, a dark band, a monitor) is captured. Anything else
    // (the phone summary) is captured where it stands.
    const isolated = await p.evaluate((s) => {
      const el = document.querySelector(s); const wrap = el.closest('.slip-wrap');
      if (!wrap) { el.scrollIntoView({ block: 'center' }); return false; }
      const width = el.getBoundingClientRect().width;   // the type is sized from the width, so the copy keeps it
      const copy = wrap.cloneNode(true);
      if (copy.classList.contains('slip-wrap')) copy.className = 'slip-wrap';   // drop a page's own placement classes
      copy.querySelectorAll('.printer').forEach((n) => n.remove());
      copy.style.width = width + 'px';
      const stage = document.createElement('div'); stage.id = 'capture-stage';
      stage.style.cssText = `position:absolute;left:0;top:0;z-index:2147483647;padding:24px;width:${width}px;background:none;`;
      stage.appendChild(copy);
      for (const n of document.body.children) n.style.setProperty('display', 'none', 'important');
      document.body.appendChild(stage);
      document.documentElement.style.background = 'none'; document.body.style.background = 'none';
      return true;
    }, sel);
    const el = p.locator(isolated ? `#capture-stage ${sel}` : sel).first();
    await p.waitForTimeout(1500);
    await el.screenshot({ path: path.join(ST, out), omitBackground: true });
    console.log(out);
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
