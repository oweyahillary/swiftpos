// _render-banner.cjs — render the every-business banner (FB cover + square) to PNGs in exports/.
//   cd docs/marketing/posters && node _render-banner.cjs
// Same approach as _render-social.cjs: playwright-core + the installed Chromium. Local only.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const here = __dirname;
const out = path.join(here, 'exports');
fs.mkdirSync(out, { recursive: true });

const TARGETS = [
  ['banner.html', '.board.cover', 'zaptill-banner-fb-cover'],   // 1640x624 — Facebook page cover
  ['banner.html', '.board.feed',  'zaptill-banner-square'],     // 1080x1080 — IG / FB feed
];
const DPRS = [[1, ''], [2, '-hd']];

(async () => {
  const b = await chromium.launch({ executablePath: exe });
  for (const [dpr, suffix] of DPRS) {
    const ctx = await b.newContext({ deviceScaleFactor: dpr, viewport: { width: 1800, height: 1300 } });
    const p = await ctx.newPage();
    for (const [file, sel, name] of TARGETS) {
      await p.goto('file://' + path.join(here, file).replace(/\\/g, '/'));
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(450);
      const fo = path.join(out, `${name}${suffix}.png`);
      await p.locator(sel).first().screenshot({ path: fo });
      console.log('wrote', path.relative(here, fo));
    }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
