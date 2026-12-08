// _render-social.cjs — render the social assets (pfp + first-post) to PNGs in exports/.
//   cd docs/marketing/posters && node _render-social.cjs
// Reuses the till-shots approach: playwright-core + the installed Chromium. Local only, no cloud.
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const here = __dirname;
const out = path.join(here, 'exports');
fs.mkdirSync(out, { recursive: true });

// [htmlFile, selector, outputBasename]
const TARGETS = [
  ['pfp.html',        '.avatar',        'zaptill-pfp'],
  ['first-post.html', '.board.square',  'first-post-feed'],
  ['first-post.html', '.board.story',   'first-post-story'],
];
const DPRS = [[1, ''], [2, '-hd']];

(async () => {
  const b = await chromium.launch({ executablePath: exe });
  for (const [dpr, suffix] of DPRS) {
    const ctx = await b.newContext({ deviceScaleFactor: dpr, viewport: { width: 1400, height: 2200 } });
    const p = await ctx.newPage();
    for (const [file, sel, name] of TARGETS) {
      await p.goto('file://' + path.join(here, file).replace(/\\/g, '/'));
      await p.evaluate(() => document.fonts.ready);
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.complete && i.naturalWidth
        ? 1 : new Promise((r) => { i.onload = i.onerror = r; }))));
      await p.waitForTimeout(350);
      const file_out = path.join(out, `${name}${suffix}.png`);
      await p.locator(sel).first().screenshot({ path: file_out });
      console.log('wrote', path.relative(here, file_out));
    }
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
