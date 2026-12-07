// The demo cloud: answers the web app's calls (open-web.cjs routes them here) from the demo business. Each area's routes
// live in their own module (api/<area>.cjs), written from the real server's route (apps/server/src/routes/<area>.ts) so
// the answers have the shapes the screens expect. A call no module answers is recorded in `unknown` (and gets {}), so a
// lesson's capture can say which call still needs a route.
//   const server = makeServer('hotels', scenario, unknown); await server.answer('GET', 'api', '/api/branches', query, body)
const fs = require('fs'); const path = require('path');
// core.cjs first; then the areas. A route registered later wins over an earlier one for the same call, so an area module
// can answer a call core.cjs answers by default.
const AREAS = ['core.cjs', ...fs.readdirSync(__dirname).filter((f) => f.endsWith('.cjs') && !['index.cjs', 'util.cjs', 'core.cjs'].includes(f)).sort()];

function makeServer(biz, scenario = {}, unknown = new Set()) {
  const D = require('../demo/index.cjs').load(biz, scenario);   // a fresh copy of the business for this page: edits stay in it
  const routes = [];
  const r = (method, pattern, fn) => {
    const keys = []; const rx = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
    routes.push({ method, rx, keys, fn });
  };
  for (const f of AREAS) require(path.join(__dirname, f))(r, D);
  return {
    D,
    supabaseSession: () => D.supabaseSession(),
    tokens: () => D.tokens(),
    async answer(method, host, pathname, q, body) {
      if (method === 'OPTIONS') return { status: 204, raw: '' };
      const p = host === 'sb' ? '/sb' + pathname : pathname;
      for (const rt of [...routes].reverse()) {
        if (rt.method !== method && rt.method !== '*') continue;
        const m = p.match(rt.rx); if (!m) continue;
        const params = Object.fromEntries(rt.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        try {
          const out = await rt.fn({ q, body: body || {}, params, D, method });
          if (out && out.__status) return { status: out.__status, json: out.json };
          return { json: out === undefined ? {} : out };
        } catch (e) { return { status: 500, json: { error: String(e.message || e) } }; }
      }
      unknown.add(`${method} ${p}`);
      return { json: {} };
    },
  };
}
module.exports = { makeServer };
