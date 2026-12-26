// Screenshot a dashboard route against the mock server, with a faked logged-in session.
// node dash-shoot.cjs <route> <outPng> [dpr]    e.g. "" overview.png 2
const { chromium } = require('C:/swiftpos/pos/apps/website/node_modules/playwright-core');
(async () => {
  const [route, out, dpr] = process.argv.slice(2);
  const b = await chromium.launch({ executablePath: process.env.CHROME });
  const p = await b.newPage({ viewport: { width: 1512, height: 950 }, deviceScaleFactor: Number(dpr || 2) });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
  // Public surfaces (KDS, customer display, QR menu) are self-contained and sign out any owner session — don't inject it there.
  const publicSurface = /^\/(kds|customer-display|menu|login)/.test(route.startsWith('/') ? route : '/dashboard/' + route);
  await p.addInitScript((injectOwner) => {
    const far = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
    const b64 = (o) => btoa(JSON.stringify(o)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    const access = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: 'u-owner', role: 'authenticated', email: 'achieng@mamalishe.co.ke', exp: far }) + '.sig';
    const session = { access_token: access, token_type: 'bearer', expires_in: 31536000, expires_at: far, refresh_token: 'fake-refresh', user: { id: 'u-owner', aud: 'authenticated', role: 'authenticated', email: 'achieng@mamalishe.co.ke', app_metadata: {}, user_metadata: { name: 'Achieng' }, created_at: '2026-01-01T00:00:00Z' } };
    try {
      if (injectOwner) {
        localStorage.setItem('sb-demo-auth-token', JSON.stringify(session));
        localStorage.setItem('swiftpos_access_token', access);
        localStorage.setItem('swiftpos_refresh_token', 'fake-refresh');
        localStorage.setItem('swiftpos_active_branch', 'br-1');
      }
      const kdsPayload = btoa(JSON.stringify({ branchId: 'br-1', branch_id: 'br-1', businessId: 'biz-1', exp: far }));
      localStorage.setItem('swiftpos_kds_token', 'h.' + kdsPayload + '.sig');
    } catch (e) {}
  }, !publicSurface);
  await p.route('**demo.supabase.co**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const urlPath = route.startsWith('/') ? route : '/dashboard/' + route;
  await p.goto('http://localhost:4000' + urlPath, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1400);
  await p.screenshot({ path: out });
  await b.close();
  if (errs.length) console.log('console errors:', errs.slice(0, 6).join(' | '));
  console.log('wrote', out);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
