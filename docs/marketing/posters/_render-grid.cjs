// _render-grid.cjs — render the IG 3-tile grid banner: one 3240x1080 panorama clipped into three 1080x1080 squares.
//   cd docs/marketing/posters && node _render-grid.cjs
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const here = __dirname;
const out = path.join(here, 'exports');
fs.mkdirSync(out, { recursive: true });

// [outputBasename, clip] — left, middle, right thirds of the panorama
const CLIPS = [
  ['zaptill-ig-grid-1-left',  { x: 0,    y: 0, width: 1080, height: 1080 }],
  ['zaptill-ig-grid-2-mid',   { x: 1080, y: 0, width: 1080, height: 1080 }],
  ['zaptill-ig-grid-3-right', { x: 2160, y: 0, width: 1080, height: 1080 }],
];
const DPRS = [[1, ''], [2, '-hd']];

(async () => {
  const b = await chromium.launch({ executablePath: exe });
  for (const [dpr, suffix] of DPRS) {
    const ctx = await b.newContext({ deviceScaleFactor: dpr, viewport: { width: 3300, height: 1120 } });
    const p = await ctx.newPage();
    await p.goto('file://' + path.join(here, 'grid-banner.html').replace(/\\/g, '/'));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(500);
    for (const [name, clip] of CLIPS) {
      const fo = path.join(out, `${name}${suffix}.png`);
      await p.screenshot({ path: fo, clip });
      console.log('wrote', path.relative(here, fo));
    }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
