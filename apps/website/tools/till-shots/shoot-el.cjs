// Screenshot one element of a local HTML file on a transparent background.
// node shoot-el.cjs <htmlAbsPath> <selector> <outPng> [dpr]
const { chromium } = require('playwright-core');
(async () => {
  const [file, sel, out, dpr] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  const p = await b.newPage({ deviceScaleFactor: Number(dpr || 3) });
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto('file:///' + file.replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await p.waitForTimeout(400);
  await p.locator(sel).first().screenshot({ path: out, omitBackground: true });
  await b.close();
  console.log('wrote', out);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
