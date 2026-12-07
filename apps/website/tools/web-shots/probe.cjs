// One web screen with the demo business, to see it and what it asks the cloud for:
//   node probe.cjs <hotels|minimarts> <path> [as] [out.png]      (the web app on :5190 — README.md)
const path = require('path');
const { chromium } = require('playwright-core');
const exe = process.env.CHROME || path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const openWeb = require('./open-web.cjs');
(async () => {
  const [biz = 'hotels', at = '/dashboard', as = 'owner', out = path.join(process.env.TEMP || '.', 'web-probe.png')] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: exe }); const errors = []; const unknown = new Set();
  const p = await openWeb(b, { biz, path: at, scenario: { as }, errors, unknown });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out });
  console.log('url', p.url()); console.log('unknown', [...unknown].join('\n  ')); console.log('errors', errors.slice(0, 8).join('\n  '));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
