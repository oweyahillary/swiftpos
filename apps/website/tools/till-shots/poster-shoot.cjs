// Render a poster board to PNG. node poster-shoot.cjs <htmlAbsPath> <feed|story> <outPng> [dpr]
const { chromium } = require('playwright-core');
(async () => {
  const [file, variant, out, dpr] = process.argv.slice(2);
  const W = 1080, H = variant === 'story' ? 1920 : 1080;
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Number(dpr || 2) });
  await p.goto('file:///' + file.replace(/\\/g, '/') + '#' + variant, { waitUntil: 'networkidle' });
  await p.waitForTimeout(700);
  await p.screenshot({ path: out });
  await b.close();
  console.log('wrote', out);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
