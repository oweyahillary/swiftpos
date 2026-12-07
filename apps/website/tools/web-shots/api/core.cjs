// Sign-in, the business, its branches and the small calls every page makes (routes/auth.ts, business.ts, branches.ts,
// version.ts, notifications.ts, changes.ts). The demo person is the owner unless the scenario says `as: 'manager'|'cashier'`.
const { status, byId } = require('./util.cjs');
module.exports = (r, D) => {
  // Supabase sign-in (the Login page): any password works for the demo owner's e-mail.
  r('POST', '/sb/auth/v1/token', () => D.supabaseSession());
  r('GET', '/sb/auth/v1/user', () => D.supabaseSession().user);
  r('POST', '/sb/auth/v1/logout', () => ({}));
  r('POST', '/api/auth/login', () => ({ accessToken: D.token(), refreshToken: 'demo-refresh', mustChangePassword: false, user: { id: D.me.id, name: D.me.name }, business: D.business }));
  r('POST', '/api/auth/refresh', () => ({ accessToken: D.token(), refreshToken: 'demo-refresh' }));
  r('POST', '/api/auth/logout', () => ({ success: true }));
  r('GET', '/api/auth/session', () => ({ owner: D.isOwner, partner: false, name: D.me.name, mustChangePassword: false,
    permissions: D.isOwner ? { '*': true } : { '*': true }, allBranches: D.isOwner, branchIds: D.isOwner ? null : [D.me.branch_id], phonePos: true }));
  r('GET', '/api/auth/otp', () => ({ enabled: false, methods: [], email: D.me.email }));
  r('GET', '/api/version', () => ({ version: '1.1.0', commit: 'demo', minDesktop: '1.0.0' }));

  r('GET', '/api/business', () => D.business);
  r('PATCH', '/api/business', ({ body }) => Object.assign(D.business, body));
  r('GET', '/api/business/cloud-trial', () => ({ trial: null, plan: null }));
  // brandLookFor (lib/themeVars.ts) shows an https logo_url or a data: logo_png: the demo's logo goes as data:.
  const logoPng = () => { const f = require('path').resolve(__dirname, '../../../public', D.business.logo_url.replace(/^\//, ''));
    return 'data:image/png;base64,' + require('fs').readFileSync(f).toString('base64'); };
  r('GET', '/api/business/branding', () => ({ accent_hex: D.business.accent, logo_png: logoPng(), logo_receipt: null, receipt_logo_enabled: true, theme_id: 'teal',
    primary_hex: D.business.accent, secondary_hex: null, updated_at: D.business.updated_at, logo_url: D.business.logo_url, themes_enabled: true, brand_colours_editable: D.isOwner }));
  r('PUT', '/api/business/branding', ({ body }) => { Object.assign(D.ext.branding ||= {}, body); return { success: true }; });

  r('GET', '/api/branches', () => D.branches);
  r('GET', '/api/branches/:id', ({ params }) => byId(D.branches, params.id) || status(404, { error: 'Branch not found' }));
  r('PUT', '/api/branches/:id', ({ params, body }) => Object.assign(byId(D.branches, params.id), body));

  // routes/flags.ts: { key: boolean }. The premium add-ons (analytics, attendance, themes) are on, as the demo business
  // pays for them; web_pos is on. An area module can add keys in D.ext.flags.
  r('GET', '/api/flags', () => ({ web_pos: true, analytics: true, attendance: true, themes: true, loyalty_enabled: false, web_hosting: false, ...(D.ext.flags || {}) }));
  // business.ts GET /settings: [{ key, value(string) }] of the allow-listed keys. D.ext.settings holds the demo's.
  r('GET', '/api/business/settings', () => Object.entries(D.ext.settings || {}).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) })));
  r('POST', '/api/business/settings', ({ body }) => { (D.ext.settings ||= {})[body.key] = body.value; return { success: true }; });

  r('GET', '/api/notifications', () => ({ notifications: [], unreadCount: 0 }));   // routes/notifications.ts
  r('GET', '/api/changes/count', () => ({ count: 0 }));
  r('GET', '/api/credit/sales/count', () => ({ count: 0 }));
  r('GET', '/api/stock/requests/count', () => ({ count: 0 }));
};
