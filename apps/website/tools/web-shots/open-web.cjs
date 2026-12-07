// Opens the real ZapTill web app (apps/dashboard, served by `vite` on :5190 from a checkout of main — see README.md) in a
// page whose server is the demo business: every call to the cloud API (http://api.demo.test) and to Supabase's sign-in
// (http://sb.demo.test) is answered here, in Node, by api/ (the routes) from demo/<biz>.cjs (the business). Nothing
// leaves this PC: no dev, no prod, no account.
//   const page = await openWeb(browser, { biz: 'hotels', path: '/dashboard', signedIn: true, scenario, dpr, errors })
const path = require('path');
const { makeServer } = require('./api/index.cjs');
const WEB = process.env.WEB_URL || 'http://localhost:5190';
const SB_KEY = 'sb-sb-auth-token';   // supabase-js keys its session by the URL's first label: http://sb.demo.test → "sb"

module.exports = async function openWeb(b, { biz = 'hotels', path: at = '/dashboard', signedIn = true, scenario = {}, w = 1280, h = 800, dpr = 1, errors = [], unknown = new Set() } = {}) {
  const server = makeServer(biz, scenario, unknown);
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await ctx.route(/^http:\/\/(api|sb)\.demo\.test\//, async (route) => {
    const req = route.request(); const u = new URL(req.url());
    let body = null; try { body = req.postDataJSON(); } catch { body = req.postData(); }
    const res = await server.answer(req.method(), u.host.startsWith('sb') ? 'sb' : 'api', u.pathname, Object.fromEntries(u.searchParams), body);
    await route.fulfill({ status: res.status ?? 200, contentType: res.type || 'application/json', body: res.raw ?? JSON.stringify(res.json ?? {}),
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  });
  // The demo photos and logos (the website's public/demo-*): the dashboard's dev server does not have them.
  const PUB = require('path').resolve(__dirname, '../../public');
  await ctx.route(/\/demo-(brands|products)\//, async (route) => {
    const f = require('path').join(PUB, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!require('fs').existsSync(f)) return route.fulfill({ status: 404, body: '' });
    const ext = f.split('.').pop(); await route.fulfill({ status: 200, contentType: { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', svg: 'image/svg+xml' }[ext] || 'application/octet-stream', body: require('fs').readFileSync(f) });
  });
  if (signedIn) await ctx.addInitScript(([key, session, tokens]) => {
    if (sessionStorage.getItem('__seeded')) return; sessionStorage.setItem('__seeded', '1');
    localStorage.setItem(key, JSON.stringify(session));
    for (const [k, v] of Object.entries(tokens)) localStorage.setItem(k, v);
  }, [SB_KEY, server.supabaseSession(), server.tokens()]);
  await ctx.clock.setFixedTime(server.D.now);   // the demo's today, 16:30: the day's sales so far, today's shifts open
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + (process.env.STACK ? e.stack : e.message)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  p.server = server;
  await p.goto(WEB + at, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  return p;
};
