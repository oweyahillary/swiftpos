// Opens the real till renderer (served by serve.cjs on :5180) in a page wired to the demo data: the scenario (mock.js
// reads window.__SCENARIO), the business type's extra data (EXTRA: shop.js, petrol.js; mock.js answers those first)
// and the wrapped preload (make-bundle.cjs). Shared by run.cjs (one screen) and ../training/capture.cjs (a lesson).
//   const page = await openTill(browser, { scenario, extra, w, h, dpr, at, errors })
const path = require('path'); const fs = require('fs');
module.exports = async function openTill(b, { scenario = {}, extra = process.env.EXTRA || 'extra.js', w = 1280, h = 800, dpr = 1, at = null, errors = [] } = {}) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  if (at) await p.clock.setFixedTime(new Date(at));
  await p.addInitScript(`window.__SCENARIO = ${JSON.stringify(scenario)};`);
  await p.addInitScript({ path: path.join(__dirname, 'mock.js') });
  // extra: one file, or several in order separated by commas (shop.js,server.js: the minimart, then its branch server).
  for (const x of String(extra || '').split(',').filter(Boolean)) if (fs.existsSync(path.join(__dirname, x))) await p.addInitScript({ path: path.join(__dirname, x) });
  await p.addInitScript({ path: path.join(__dirname, 'preload.bundle.js') });
  await p.goto('http://localhost:5180/', { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  return p;
};
