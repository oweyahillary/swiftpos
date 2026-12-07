// Settings: Users and access (routes/staff.ts — the staff, roles and their rights, web dashboard access, e-mail alerts),
// Devices and printers (routes/devices.ts — terminals and device approvals; printers.ts; stations.ts; kitchen.ts's KDS
// token is in people.cjs), and Business (payment-methods.ts, controls.ts — POS options, lossAlerts.ts settings,
// credit.ts approvers, mpesaSettings.ts / c2bSettings.ts, webhooks.ts, etims.ts, business.ts branding per branch and the
// customer screen, branches.ts set-main / staff, tables.ts for the floor plan). The rights catalogue and the built-in roles
// are the real ones (packages/core/src/permissions.ts of the web app's checkout). Demo data in D.ext.config.
// No secret is ever shown: M-Pesa keys only as "saved" and a last-4, a webhook's signing secret masked.
const fs = require('fs'); const path = require('path');
const { status, r2, byId } = require('./util.cjs');
const CORE = path.join(process.env.TRAIN_REPO || 'C:/swiftpos/pos-train', 'packages/core/src');
const P = require(path.join(CORE, 'permissions.ts'));
const N = require(path.join(CORE, 'notificationPrefs.ts'));

// Calls another area may answer (the menu's categories, the POS's tables): answered here only when no other module does.
const others = fs.readdirSync(__dirname).filter((f) => f.endsWith('.cjs') && !['settings.cjs', 'index.cjs', 'util.cjs'].includes(f))
  .map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
const elsewhere = (route) => others.includes(`'${route}'`);

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

module.exports = (r, D) => {
  const X = D.ext.config ||= {};
  const type = D.business.type;
  const branchName = (id) => (D.branches.find((b) => b.id === id) || {}).name || null;
  const emailDomain = D.business.email.split('@')[1];

  // The receipt's own text (Settings › Business › Profile; core.cjs answers /api/business/settings from D.ext.settings).
  const S = D.ext.settings ||= {};
  S.receipt_header ??= `${D.business.address || ''}${D.business.phone ? ` · Tel ${D.business.phone}` : ''}`.replace(/^ · /, '');
  S.receipt_footer ??= `Thank you for ${D.food ? 'dining' : 'shopping'} with us!`;

  // ── Roles: the owner's and the built-in roles a business of this type gets (A514), with their real keys ────────────
  if (!X.built) {
    X.built = true;
    const built = P.builtInRolesFor(type);
    for (const b of built) {
      const id = 'role-' + slug(b.name);
      let row = D.roles.find((x) => x.id === id);
      if (!row) { row = { id, business_id: D.BIZ, name: b.name, created_at: D.roles[0].created_at }; D.roles.push(row); }
      Object.assign(row, { description: b.description, is_default: true, keys: [...new Set(b.keys)].filter((k) => k !== '*') });
    }
    const owner = D.roles.find((x) => x.id === 'role-owner'); Object.assign(owner, { description: 'The business owner - every right, every branch', is_default: true, keys: ['*'] });
    // Managers sign in to the web dashboard with their e-mail; the rest by PIN at the POS.
    D.users.forEach((u) => {
      if (u.role_name === 'Manager' && !u.email) u.email = `${u.name.toLowerCase().split(' ')[0]}@${emailDomain}`;
      u.hourly_rate = u.hourly_rate ?? ({ Manager: 450, Cashier: 250, Waiter: 220, Kitchen: 280, Storekeeper: 240 }[u.role_name] ?? null);
      u.override_keys = u.override_keys || {};
      u.can_authorize = u.role_name === 'Manager';
    });
    // The second cashier may also give discounts (one custom right), to show what an override looks like.
    const c2 = D.users.find((u) => u.id === 'u-cashier2'); if (c2) c2.override_keys = { 'sales.discount': true };
    X.web = {};
    D.users.filter((u) => u.role_name === 'Manager').forEach((u, i) => { X.web[u.id] = { status: i === 0 ? 'active' : 'invited', granted_at: D.iso(D.at(40 - i * 25, 10, 0)),
      activated_at: i === 0 ? D.iso(D.at(39, 8, 30)) : null, revoked_at: null }; });
    X.prefs = {};
  }
  const roleOf = (u) => D.roles.find((x) => x.id === u.role_id);
  const isOwnerRole = (role) => role && /^(owner|admin)$/i.test(role.name);
  const held = () => (D.isOwner ? new Set(['*']) : P.expandKeys(roleOf(D.me)?.keys || []));
  const mayGive = (role) => D.isOwner ? !isOwnerRole(role) : (!isOwnerRole(role) && (role.keys || []).every((k) => held().has(k)));
  const roleOut = (role) => ({ id: role.id, name: role.name, description: role.description ?? null, is_default: !!role.is_default, role_permissions: [],
    keys: isOwnerRole(role) ? ['*'] : [...P.expandKeys(role.keys || [])].filter((k) => k !== '*'), is_owner_role: !!isOwnerRole(role),
    assignable: mayGive(role), editable: D.isOwner && !isOwnerRole(role), members: D.users.filter((u) => u.role_id === role.id && u.status === 'active').length });
  const staffOut = (u) => {
    const role = roleOf(u);
    return { id: u.id, name: u.name, email: u.email ?? null, phone: u.phone ?? null, status: u.status, created_at: u.created_at, updated_at: u.updated_at, hourly_rate: u.hourly_rate ?? null,
      roles: role ? { id: role.id, name: role.name, description: role.description ?? null } : null,
      user_branches: u.branch_id ? [{ branch_id: u.branch_id, branches: { id: u.branch_id, name: branchName(u.branch_id) } }] : [],
      user_permissions: Object.entries(u.override_keys || {}).map(([k, g]) => ({ permission_id: 'perm-' + k, granted: g, permissions: { key: k } })),
      override_keys: u.override_keys || {}, can_authorize: !!u.can_authorize, is_self: u.id === D.me.id };
  };

  // ── Users and access ────────────────────────────────────────────────────────────────────────────────────────────────
  r('GET', '/api/staff', ({ q }) => {
    let list = D.users.slice();
    if (!D.isOwner) list = list.filter((u) => u.branch_id === D.me.branch_id && !isOwnerRole(roleOf(u)));
    else if (q.branch_id && q.branch_id !== 'all') list = list.filter((u) => !u.branch_id || u.branch_id === q.branch_id);
    return list.sort((a, b) => a.name.localeCompare(b.name)).map(staffOut);
  });
  r('GET', '/api/staff/roles', () => D.roles.slice().sort((a, b) => a.name.localeCompare(b.name)).map(roleOut));
  r('GET', '/api/staff/permissions', () => P.permissionsForType(type).map((p) => ({ id: 'perm-' + p.key, key: p.key, label: p.label, description: p.description,
    group: p.group, surface: p.surface, view: p.view === true, personal: p.personal === true, parent: P.parentOf(p.key), parts: [...P.partsOf(p.key)], kind: P.permissionKind(p.key) })));
  r('GET', '/api/staff/permission-groups', () => P.permissionGroupsForType(type));
  r('GET', '/api/staff/web-access', () => (D.isOwner ? X.web : status(403, { error: 'Only the owner gives web dashboard access.' })));
  r('POST', '/api/staff/:id/web-access', ({ params }) => { X.web[params.id] = { status: 'invited', granted_at: D.iso(D.now), activated_at: null, revoked_at: null }; return { status: 'invited', emailed: true }; });
  r('DELETE', '/api/staff/:id/web-access', ({ params }) => { if (X.web[params.id]) Object.assign(X.web[params.id], { status: 'revoked', revoked_at: D.iso(D.now) }); return { success: true }; });
  r('POST', '/api/staff/:id/reset-otp', () => ({ success: true }));
  r('GET', '/api/staff/authorizers', () => D.users.filter((u) => u.can_authorize && u.status === 'active').map((u) => ({ id: u.id, name: u.name, role: u.role_name })));
  const alerts = (keys) => N.alertsForKeys(keys).map((a) => ({ key: a.key, label: a.label, description: a.description, enabled: (X.prefs[D.me.id] || {})[a.key] !== false }));
  r('GET', '/api/staff/:userId/notification-prefs', ({ params }) => { const u = byId(D.users, params.userId);
    return { alerts: N.alertsForKeys(u ? P.expandKeys(roleOf(u)?.keys || []) : []).map((a) => ({ key: a.key, label: a.label, description: a.description, enabled: (X.prefs[params.userId] || {})[a.key] !== false })) }; });
  r('PUT', '/api/staff/:userId/notification-prefs', ({ params, body }) => { (X.prefs[params.userId] ||= {})[body.alert_type] = body.enabled !== false; return { ok: true }; });
  // after the :userId routes, so /me is not read as a person's id (the later route wins)
  r('GET', '/api/staff/me/notification-prefs', () => ({ alerts: alerts(D.isOwner ? new Set(['*']) : P.expandKeys(roleOf(D.me)?.keys || [])) }));
  r('PUT', '/api/staff/me/notification-prefs', ({ body }) => { (X.prefs[D.me.id] ||= {})[body.alert_type] = body.enabled !== false; return { ok: true }; });
  // auth.ts POST /password/change: the owner's own password (Users and access › My sign-in).
  r('POST', '/api/auth/password/change', ({ body }) => {
    if (!D.isOwner) return status(403, { error: 'Only the owner signs in with a password. Managers use their PIN — the owner can change it in Staff.' });
    if (String(body.new_password || '').length < 8) return status(400, { error: 'Use at least 8 characters.', code: 'WEAK_PASSWORD' });
    if (String(body.new_password) === String(body.current_password)) return status(400, { error: 'The new password is the same as the old one.' });
    return { ok: true, message: 'Password changed. Other browsers signed in to this account were signed out.' };
  });
  r('POST', '/api/staff', ({ body }) => {
    if (!String(body.name || '').trim()) return status(400, { error: 'name is required' });
    let roleId = body.role_id;
    if (body.partner) roleId = 'role-general-manager';
    const role = byId(D.roles, roleId) || D.roles.find((x) => x.name === 'Cashier');
    const branch = (body.branch_ids || [])[0] || null;
    const u = { id: 'u-new' + (D.users.length + 1), business_id: D.BIZ, name: body.name.trim(), email: body.email || null, phone: body.phone || null, role_id: role.id, role_name: role.name,
      branch_id: branch, status: 'active', last_active_at: null, created_at: D.iso(D.now), updated_at: D.iso(D.now), must_change_password: false,
      hourly_rate: body.hourly_rate != null && body.hourly_rate !== '' ? Number(body.hourly_rate) : null, override_keys: body.override_keys || {}, can_authorize: !!body.override_pin };
    D.users.push(u);
    if (body.partner || body.web_access) { X.web[u.id] = { status: 'invited', granted_at: D.iso(D.now), activated_at: null, revoked_at: null };
      return { id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, role_id: u.role_id, web_access: { status: 'invited', emailed: true } }; }
    return { id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, role_id: u.role_id, created_at: u.created_at };
  });
  r('PATCH', '/api/staff/:id', ({ params, body }) => {
    const u = byId(D.users, params.id); if (!u) return status(404, { error: 'Staff member not found' });
    for (const k of ['name', 'email', 'phone', 'status']) if (body[k] !== undefined) u[k] = body[k];
    if (body.role_id) { const role = byId(D.roles, body.role_id); if (role) { u.role_id = role.id; u.role_name = role.name; } }
    if (body.branch_ids !== undefined) u.branch_id = body.branch_ids[0] || null;
    if (body.override_keys !== undefined) u.override_keys = body.override_keys || {};
    if (body.hourly_rate !== undefined) u.hourly_rate = body.hourly_rate === null || body.hourly_rate === '' ? null : Number(body.hourly_rate);
    if (body.override_pin !== undefined && body.override_pin !== null) u.can_authorize = body.override_pin !== '';
    u.updated_at = D.iso(D.now);
    return { id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, role_id: u.role_id, updated_at: u.updated_at };
  });
  r('DELETE', '/api/staff/:id', ({ params }) => { const u = byId(D.users, params.id); if (!u) return status(404, { error: 'Staff member not found' });
    if (u.id === D.me.id) return status(400, { error: 'You cannot deactivate yourself', code: 'SELF_DEACTIVATE' }); u.status = 'inactive'; return { success: true }; });
  r('PUT', '/api/staff/roles/:roleId/permissions', ({ params, body }) => { const role = byId(D.roles, params.roleId); if (!role) return status(404, { error: 'Role not found' });
    role.keys = (body.keys || []).filter((k) => k !== '*'); return { success: true, keys: role.keys }; });
  r('POST', '/api/staff/roles', ({ body }) => {
    if (!String(body.name || '').trim()) return status(400, { error: 'name is required' });
    if (D.roles.some((x) => x.name.toLowerCase() === body.name.trim().toLowerCase())) return status(409, { error: `A role called "${body.name.trim()}" already exists` });
    const from = body.copy_from ? byId(D.roles, body.copy_from) : null;
    const role = { id: 'role-' + slug(body.name), business_id: D.BIZ, name: body.name.trim(), description: body.description || null, is_default: false, created_at: D.iso(D.now),
      keys: body.keys || (from ? [...(from.keys || [])] : []) };
    D.roles.push(role); return { ...roleOut(role) };
  });
  r('PATCH', '/api/staff/roles/:roleId', ({ params, body }) => { const role = byId(D.roles, params.roleId); if (!role) return status(404, { error: 'Role not found' });
    if (body.name) role.name = body.name.trim(); if (body.description !== undefined) role.description = body.description; return roleOut(role); });
  r('DELETE', '/api/staff/roles/:roleId', ({ params }) => { const role = byId(D.roles, params.roleId); if (!role) return status(404, { error: 'Role not found' });
    const members = D.users.filter((u) => u.role_id === role.id && u.status === 'active').length;
    if (members) return status(409, { error: 'Role in use', code: 'ROLE_IN_USE', members });
    D.roles.splice(D.roles.indexOf(role), 1); return { success: true }; });
  r('GET', '/api/branches/:id/staff', ({ params }) => D.users.filter((u) => u.branch_id === params.id)
    .map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, status: u.status, role_id: u.role_id, roles: { name: u.role_name }, role_name: u.role_name })));
  // branches.ts /:id/settings (the branch's overrides, a key -> value map) and /:id/mpesa (what its customers pay to:
  // its own number and the business-wide one an older set-up left).
  X.branchSettings ||= Object.fromEntries(D.branches.map((b, i) => [b.id, D.food
    ? (i === 0 ? { receipt_pay_label: 'M-Pesa Paybill', receipt_pay_number: '4078211', receipt_pay_account: 'NGONG' } : { receipt_pay_label: 'M-Pesa Paybill', receipt_pay_number: '4078211', receipt_pay_account: 'WESTLANDS' })
    : (i === 0 ? { receipt_pay_label: 'M-Pesa Till', receipt_pay_number: '5523817' } : { receipt_pay_label: 'M-Pesa Till', receipt_pay_number: '5523904' })]));
  const bset = (id) => (X.branchSettings[id] ||= {});
  const mpesaOf = (m) => { const n = String(m.receipt_pay_number || '').trim(); if (!n) return null;
    const a = String(m.receipt_pay_account || '').trim();
    return /pay\s*bill/i.test(String(m.receipt_pay_label || '')) ? { kind: 'paybill', number: n, account: a || null } : { kind: 'buy_goods', number: n, account: null }; };
  r('GET', '/api/branches/:id/settings', ({ params }) => (byId(D.branches, params.id) ? { ...bset(params.id) } : status(404, { error: 'Branch not found' })));
  r('POST', '/api/branches/:id/settings', ({ params, body }) => { const m = bset(params.id);
    if (/^receipt_pay_/.test(body.key || '')) return status(400, { error: "The branch's M-Pesa number is set on its POS: Manager › Settings › M-Pesa.", code: 'MPESA_ON_TILL' });
    if (body.value === null || body.value === undefined) delete m[body.key]; else m[body.key] = typeof body.value === 'string' ? body.value : JSON.stringify(body.value);
    return { success: true }; });
  r('GET', '/api/branches/:id/mpesa', ({ params }) => (byId(D.branches, params.id) ? { own: mpesaOf(bset(params.id)), inherited: null, canEdit: !!D.isOwner } : status(404, { error: 'Branch not found' })));
  r('PUT', '/api/branches/:id/mpesa', ({ params, body }) => { const m = bset(params.id);
    for (const k of ['receipt_pay_label', 'receipt_pay_number', 'receipt_pay_account']) delete m[k];
    if (!body.clear) { m.receipt_pay_label = body.kind === 'paybill' ? 'M-Pesa Paybill' : 'M-Pesa Till'; m.receipt_pay_number = String(body.number || ''); if (body.kind === 'paybill' && body.account) m.receipt_pay_account = body.account; }
    return { own: mpesaOf(m), changed: true }; });
  // branches.ts GET /:id/stock: the branch's stock levels (stock_levels rows with their product), lowest first — from the
  // stock area's levels (D.ext.stock.levels) when it keeps them.
  if (!elsewhere('/api/branches/:id/stock')) r('GET', '/api/branches/:id/stock', ({ params }) => {
    let lv = (D.ext.stock || {}).levels; if (lv instanceof Map) lv = [...lv.values()]; if (!Array.isArray(lv)) lv = [];
    return lv.filter((l) => l.branch_id === params.id).map((l) => { const p = byId(D.products, l.product_id) || {};
      return { id: l.id || `sl-${l.product_id}-${l.branch_id}`, branch_id: l.branch_id, product_id: l.product_id, quantity: Number(l.quantity) || 0,
        low_stock_threshold: Number(l.low_stock_threshold ?? l.reorder_level ?? p.reorder_level ?? 10) || 0,
        products: { id: p.id, name: p.name, base_price: p.base_price, status: p.status, business_id: D.BIZ, categories: { name: (p.categories || {}).name || null } } }; })
      .filter((x) => x.products.status === 'active').sort((a, b) => a.quantity - b.quantity);
  });

  // ── Devices: each POS (user_devices), approved; and one new phone asking to be approved ────────────────────────────
  if (!X.devices) {
    const cashierOf = (bid) => D.users.find((u) => u.branch_id === bid && u.role_name === 'Cashier');
    X.devices = D.devices.map((d, i) => ({ id: 'ud-' + d.id, fingerprint: 'fp-' + d.id, device_label: d.name, ip_address: d.branch_id === 'br-1' ? `192.168.1.${21 + i}` : `192.168.0.${21 + i}`,
      status: 'approved', requested_at: d.created_at, reviewed_at: d.created_at, last_seen_at: d.last_seen_at, app_version: d.app_version, schema_version: 79,
      last_sync_at: D.iso(new Date(D.now - 60000 * (i + 1))), device_id: d.id, branch_id: d.branch_id, device_role: D.devices.filter((x) => x.branch_id === d.branch_id).length > 1 && d.name === D.devices.filter((x) => x.branch_id === d.branch_id)[0].name ? 'node' : 'till',
      terminal_code: d.terminal_code, created_at: d.created_at, user_id: null, users: null, mac_address: ['B4:2E:99:1A:0C:' + (40 + i), '00:E0:4C:68:12:' + (10 + i)][i % 2],
      retired_at: null, disabled_at: null, away_state: 'home', away_since: null, away_last_at: null, away_seen: null, role_conflict_at: null, device_secret_hash: 'set' }));
    // An older POS taken out of use (the Retired list), and a manager's phone waiting for approval.
    const wlm = D.users.find((u) => u.id === 'u-wl-cashier');
    X.devices.push({ id: 'ud-old', fingerprint: 'fp-old', device_label: 'Old counter PC', ip_address: '192.168.1.19', status: 'approved', requested_at: D.iso(D.at(300, 9, 0)),
      reviewed_at: D.iso(D.at(300, 9, 5)), last_seen_at: D.iso(D.at(95, 21, 0)), app_version: '1.0.19', schema_version: 71, last_sync_at: D.iso(D.at(95, 21, 0)), device_id: 'dev-old',
      branch_id: 'br-1', device_role: 'till', terminal_code: D.branches[0].code + '-T0', created_at: D.iso(D.at(300, 9, 0)), user_id: null, users: null, mac_address: '00:1B:44:11:3A:B7',
      retired_at: D.iso(D.at(94, 10, 0)), disabled_at: null, away_state: null, role_conflict_at: null, device_secret_hash: 'set' });
    X.devices.push({ id: 'ud-phone', fingerprint: 'fp-phone', device_label: `${wlm.name}'s phone`, ip_address: '41.90.64.12', status: 'pending', requested_at: D.iso(new Date(D.now - 35 * 60000)),
      reviewed_at: null, last_seen_at: D.iso(new Date(D.now - 35 * 60000)), app_version: '0.5.0', schema_version: null, last_sync_at: null, device_id: null, branch_id: 'br-2',
      device_role: null, terminal_code: null, created_at: D.iso(new Date(D.now - 35 * 60000)), user_id: wlm.id, users: { id: wlm.id, name: wlm.name, email: wlm.email, roles: { name: wlm.role_name } },
      mac_address: null, retired_at: null, disabled_at: null, away_state: null, role_conflict_at: null, device_secret_hash: null });
    (D.ext.settings ||= {}).require_device_registration = 'true';
  }
  const devOut = ({ mac_address, retired_at, disabled_at, away_state, away_since, away_last_at, away_seen, role_conflict_at, device_secret_hash, schema_version, ...d }) => ({ ...d, schema_version, branch_name: branchName(d.branch_id) });
  r('GET', '/api/devices', ({ q }) => X.devices.filter((d) => !q.status || d.status === q.status).sort((a, b) => b.requested_at.localeCompare(a.requested_at)).map(devOut));
  r('GET', '/api/devices/fleet', ({ q }) => {
    const hours = (iso) => (iso ? Math.floor((D.now - Date.parse(iso)) / 3_600_000) : null);
    const open = (devId) => { const s = D.shifts.filter((x) => x.device_id === devId && x.status === 'open').sort((a, b) => b.opened_at.localeCompare(a.opened_at))[0];
      return s ? { cashier: (D.users.find((u) => u.id === s.cashier_id) || {}).name || null, openedAt: s.opened_at } : null; };
    const fleet = X.devices.filter((d) => d.status === 'approved' && (q.retired === '1' ? !!d.retired_at : !d.retired_at)).map((d) => ({
      id: d.id, deviceId: d.device_id, label: d.device_label, user: d.users ? d.users.name : null, appVersion: d.app_version, schemaVersion: d.schema_version,
      lastSeenAt: d.last_seen_at, lastSyncAt: d.last_sync_at, hoursSinceSync: hours(d.last_sync_at), hoursSinceSeen: hours(d.last_seen_at), terminalCode: d.terminal_code,
      role: d.device_role, branchName: branchName(d.branch_id), mac: d.mac_address, activeShift: d.device_id ? open(d.device_id) : null, retiredAt: d.retired_at,
      servingConflict: false, conflictAt: null, noDeviceSecret: false, disabled: !!d.disabled_at, disabledAt: d.disabled_at, awayState: d.away_state, awaySince: null, awayLastAt: null, awaySeen: null }));
    fleet.sort((a, b) => (b.hoursSinceSync ?? 0) - (a.hoursSinceSync ?? 0));
    return { fleet, requiredSchema: 79 };
  });
  const dev = (id) => byId(X.devices, id);
  r('PATCH', '/api/devices/:id/label', ({ params, body }) => { const d = dev(params.id); if (!d) return status(404, { error: 'Device not found' }); d.device_label = String(body.label || '').trim(); return { success: true, device_label: d.device_label }; });
  r('PATCH', '/api/devices/:id/approve', ({ params }) => { const d = dev(params.id); if (!d) return status(404, { error: 'Device not found' }); d.status = 'approved'; d.reviewed_at = D.iso(D.now); return { success: true }; });
  r('PATCH', '/api/devices/:id/reject', ({ params }) => { const d = dev(params.id); if (!d) return status(404, { error: 'Device not found' }); d.status = 'rejected'; d.reviewed_at = D.iso(D.now); return { success: true }; });
  r('PATCH', '/api/devices/:id/retire', ({ params }) => { const d = dev(params.id); if (d) d.retired_at = D.iso(D.now); return { success: true }; });
  r('PATCH', '/api/devices/:id/unretire', ({ params }) => { const d = dev(params.id); if (d) d.retired_at = null; return { success: true }; });
  r('PATCH', '/api/devices/:id/disable', ({ params }) => { const d = dev(params.id); if (d) d.disabled_at = D.iso(D.now); return { success: true }; });
  r('PATCH', '/api/devices/:id/enable', ({ params }) => { const d = dev(params.id); if (d) d.disabled_at = null; return { success: true }; });
  r('DELETE', '/api/devices/:id', ({ params }) => { const d = dev(params.id); if (d) d.status = 'rejected'; return { success: true }; });

  // ── Printers (front of house and stations, per branch) and print stations ──────────────────────────────────────────
  if (!X.printers) {
    X.printers = []; let n = 0;
    const kitchenCats = D.categories.filter((c) => c.is_kitchen).map((c) => c.id); const drinkCats = D.categories.filter((c) => !c.is_kitchen).map((c) => c.id);
    const add = (branch_id, name, printer_name, ptype, extra = {}) => X.printers.push({ id: 'pr' + (++n), business_id: D.BIZ, branch_id, name, printer_name, type: ptype, paper_width: 80,
      category_ids: [], is_default_receipt: false, connection_type: 'qz', enabled: true, created_at: D.iso(D.at(200, 10, 0)), updated_at: D.iso(D.at(200, 10, 0)), ...extra });
    // Westlands has its printers set up (the lesson adds Ngong Road's); the web POS at Ngong Road prints by the browser.
    D.branches.filter((b) => b.id !== 'br-1').forEach((b) => {
      add(b.id, 'Counter receipt', 'EPSON TM-T20III', 'receipt', { is_default_receipt: true });
      if (D.food) { add(b.id, 'Kitchen', 'XPrinter XP-80C', 'kitchen', { category_ids: kitchenCats }); add(b.id, 'Bar', 'XPrinter XP-58', 'bar', { category_ids: drinkCats, paper_width: 58 }); }
      else add(b.id, 'Back office', 'HP LaserJet M111w', 'receipt', { connection_type: 'browser' });
    });
    X.stations = D.food
      ? [{ name: 'Kitchen', kind: 'kitchen', cats: kitchenCats.filter((id) => D.categories.find((c) => c.id === id).name !== 'Breakfast') }, { name: 'Bar', kind: 'kitchen', cats: drinkCats }, { name: 'Breakfast counter', kind: 'kitchen', cats: kitchenCats.filter((id) => D.categories.find((c) => c.id === id).name === 'Breakfast') }, { name: 'Dispatch', kind: 'dispatch', cats: [] }]
      : [{ name: 'Butchery counter', kind: 'kitchen', cats: D.categories.filter((c) => c.name === 'Butchery').map((c) => c.id) }];
    X.stations = X.stations.map((s, i) => ({ id: 'st' + (i + 1), business_id: D.BIZ, branch_id: null, name: s.name, kind: s.kind, sort_order: i + 1, active: true,
      created_at: D.iso(D.at(200, 10, 0)), updated_at: D.iso(D.at(200, 10, 0)), category_ids: s.cats }));
  }
  r('GET', '/api/printers', ({ q }) => X.printers.filter((p) => !q.branch_id || q.branch_id === 'all' || p.branch_id === q.branch_id).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)));
  r('POST', '/api/printers', ({ body }) => {
    if (!body.branch_id) return status(400, { error: 'branch_id is required' }); if (!String(body.name || '').trim()) return status(400, { error: 'name is required' });
    if (body.is_default_receipt) X.printers.forEach((p) => { if (p.branch_id === body.branch_id) p.is_default_receipt = false; });
    const p = { id: 'pr' + (X.printers.length + 10), business_id: D.BIZ, branch_id: body.branch_id, name: body.name.trim(), printer_name: (body.printer_name || '').trim() || null, type: body.type || 'receipt',
      paper_width: body.paper_width || 80, category_ids: body.category_ids || [], is_default_receipt: !!body.is_default_receipt, connection_type: body.connection_type || 'browser',
      enabled: body.enabled ?? true, created_at: D.iso(D.now), updated_at: D.iso(D.now) };
    X.printers.push(p); return p;
  });
  r('PATCH', '/api/printers/:id', ({ params, body }) => { const p = byId(X.printers, params.id); if (!p) return status(404, { error: 'Printer not found' });
    if (body.is_default_receipt) X.printers.forEach((x) => { if (x.branch_id === p.branch_id && x.id !== p.id) x.is_default_receipt = false; });
    for (const k of ['name', 'printer_name', 'type', 'paper_width', 'category_ids', 'is_default_receipt', 'connection_type', 'enabled']) if (body[k] !== undefined) p[k] = body[k];
    p.updated_at = D.iso(D.now); return p; });
  r('DELETE', '/api/printers/:id', ({ params }) => { X.printers = X.printers.filter((p) => p.id !== params.id); return { success: true }; });
  r('GET', '/api/stations', () => X.stations.slice().sort((a, b) => a.sort_order - b.sort_order));
  r('GET', '/api/stations/unassigned', () => { const routed = new Set(X.stations.flatMap((s) => s.category_ids)); return D.categories.filter((c) => !routed.has(c.id)).map((c) => ({ id: c.id, name: c.name })); });
  r('POST', '/api/stations', ({ body }) => { if (!String(body.name || '').trim()) return status(400, { error: 'name is required' });
    const s = { id: 'st' + (X.stations.length + 10), business_id: D.BIZ, branch_id: null, name: body.name.trim(), kind: body.kind || 'kitchen', sort_order: X.stations.length + 1, active: true,
      created_at: D.iso(D.now), updated_at: D.iso(D.now), category_ids: [] };
    X.stations.push(s); return s; });
  r('PATCH', '/api/stations/:id', ({ params, body }) => { const s = byId(X.stations, params.id); if (!s) return status(404, { error: 'Station not found' });
    for (const k of ['name', 'kind', 'active', 'sort_order']) if (body[k] !== undefined) s[k] = body[k]; return s; });
  r('PUT', '/api/stations/:id/categories', ({ params, body }) => { const s = byId(X.stations, params.id); if (!s) return status(404, { error: 'Station not found' });
    s.category_ids = body.category_ids || []; return { station_id: s.id, category_ids: s.category_ids }; });
  r('DELETE', '/api/stations/:id', ({ params }) => { X.stations = X.stations.filter((s) => s.id !== params.id); return { success: true }; });
  if (!elsewhere('/api/categories')) r('GET', '/api/categories', () => D.categories.slice().sort((a, b) => a.sort_order - b.sort_order).map((c) => ({ ...c, products: [{ count: D.products.filter((p) => p.category_id === c.id).length }] })));

  // ── Payments: the business's own extra methods, and which catalogue methods the POS offers ────────────────────────
  if (!X.methods) {
    // The business's own methods, both off for now (an active one is a button on the POS and a line at shift close).
    X.methods = (D.food ? [['Staff meal', false], ['Voucher', false]] : [['KCB bank transfer', false], ['Voucher', false]])
      .map(([name, on], i) => ({ id: 'pm' + (i + 1), name, code: slug(name).replace(/-/g, '_'), is_active: on, sort_order: i }));
    X.pos = { delivery_fee: D.food, pay_later_tabs: D.food, pay_before_kitchen: false, login_codes: true, approval_pin: true, rooms: false, web_pos: true };
    X.stockZero = D.food ? 'sell' : 'sold_out';
    X.loyalty = { enabled: true, earn_rate: 10 };
  }
  r('GET', '/api/payment-methods', () => X.methods.slice().sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
  r('POST', '/api/payment-methods', ({ body }) => { const name = String(body.name || '').trim(); if (!name) return status(400, { error: 'name is required' });
    const code = slug(name).replace(/-/g, '_'); if (X.methods.some((m) => m.code === code)) return status(409, { error: `A payment method like "${name}" already exists` });
    const m = { id: 'pm' + (X.methods.length + 10), name, code, is_active: true, sort_order: Number(body.sort_order) || 0 }; X.methods.push(m); return m; });
  r('PATCH', '/api/payment-methods/:id', ({ params, body }) => { const m = byId(X.methods, params.id); if (!m) return status(404, { error: 'Payment method not found' });
    if (typeof body.name === 'string' && body.name.trim()) m.name = body.name.trim(); if (typeof body.is_active === 'boolean') m.is_active = body.is_active;
    if (body.sort_order !== undefined) m.sort_order = Number(body.sort_order) || 0; return m; });
  r('DELETE', '/api/payment-methods/:id', ({ params }) => { X.methods = X.methods.filter((m) => m.id !== params.id); return { success: true }; });
  r('GET', '/api/controls', () => {
    const raw = (D.ext.settings || {}).payment_methods_enabled; let enabled; try { enabled = JSON.parse(raw); } catch { enabled = ['cash', 'mpesa', 'card', 'glovo', 'credit']; }
    return { stock: { when_zero: X.stockZero }, pos: { ...X.pos }, loyalty: { ...X.loyalty }, payments: { enabled } };
  });
  r('PUT', '/api/controls/pos/:key', ({ params, body }) => { if (!(params.key in X.pos)) return status(400, { error: `Not a POS option: ${params.key}`, code: 'UNKNOWN_OPTION' });
    X.pos[params.key] = !!body.enabled; if (params.key === 'web_pos') (D.ext.flags ||= {}).web_pos = !!body.enabled; return { key: params.key, enabled: !!body.enabled }; });
  r('PUT', '/api/controls/stock-zero', ({ body }) => { X.stockZero = body.mode; return { mode: body.mode }; });
  r('PUT', '/api/controls/loyalty', ({ body }) => { if (body.enabled !== undefined) X.loyalty.enabled = !!body.enabled; if (body.earn_rate !== undefined) X.loyalty.earn_rate = Number(body.earn_rate);
    return { ...(body.enabled !== undefined ? { enabled: !!body.enabled } : {}), ...(body.earn_rate !== undefined ? { earn_rate: Number(body.earn_rate) } : {}) }; });
  r('GET', '/api/controls/phone-pos', () => {
    if (!D.isOwner) return status(403, { error: 'Only the owner sets who sees the online POS on the phone.', code: 'OWNER_ONLY' });
    const map = X.phonePos || {};
    return { roles: D.roles.map((role) => { const owner = isOwnerRole(role); const sells = owner || (role.keys || []).includes('orders.create');
      return { id: role.id, name: role.name, is_owner_role: owner, sells, enabled: role.id in map ? map[role.id] : (owner || ['Manager', 'General Manager'].includes(role.name)) && sells }; })
      .sort((a, b) => (a.is_owner_role === b.is_owner_role ? a.name.localeCompare(b.name) : a.is_owner_role ? -1 : 1)) };
  });
  r('PUT', '/api/controls/phone-pos', ({ body }) => { X.phonePos = { ...(body.map || {}) }; return { map: X.phonePos }; });

  // ── Loss prevention (the owner's switches for the Watch list), from server/src/lib/lossAlertRules.ts ──────────────
  const KINDS = ['paid_voids', 'many_voids', 'many_refunds', 'big_discounts', 'frequent_discounts', 'free_sales', 'cash_short', 'price_below_list', 'kitchen_removed', 'parking_no_charge'];
  const DEFAULTS = { enabled: true, kinds: Object.fromEntries(KINDS.map((k) => [k, true])), paid_void_count: 2, void_count: 3, refund_count: 2, peer_multiple: 3, discount_percent: 20,
    discount_amount: 1000, big_discount_count: 2, discount_count: 5, free_count: 2, cash_tolerance: 500, cash_repeat: 3, price_count: 2, kitchen_count: 3, parking_count: 3,
    recipients: { owner: true, partners: true, managers: true }, daily_email: true };
  const LIMITS = { paid_void_count: [1, 100], void_count: [1, 100], refund_count: [1, 100], peer_multiple: [1.5, 20], discount_percent: [1, 100], discount_amount: [1, 100000000],
    big_discount_count: [1, 100], discount_count: [1, 500], free_count: [1, 100], cash_tolerance: [1, 100000000], cash_repeat: [2, 30], price_count: [1, 100], kitchen_count: [1, 100], parking_count: [1, 500] };
  const w = D.food ? { order: 'order', orders: 'orders', staff: 'staff member', staffs: 'staff', free: 'comps (orders at no charge)' } : { order: 'sale', orders: 'sales', staff: 'cashier', staffs: 'cashiers', free: 'sales at no charge' };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const LABELS = { paid_voids: [`${cap(w.orders)} voided after payment`, `A ${w.staff} voids ${w.orders} that were already paid.`], many_voids: ['Many voids by one person', `More voids than the other ${w.staffs} at the branch.`],
    many_refunds: ['Many refunds by one person', `More refunds than the other ${w.staffs} at the branch.`], big_discounts: ['Big discounts', 'Discounts typed in at the POS above the percentage or the amount.'],
    frequent_discounts: ['Frequent discounts', `More discounts typed in than the other ${w.staffs}.`], free_sales: [cap(w.free), `A ${w.order} discounted to nothing.`],
    cash_short: ['Cash short or over', 'A drawer counted short or over at the manager\'s confirm, a drawer short again and again, or a day closed short or over.'],
    price_below_list: ['Priced below the list', `${cap(w.orders)} rung up below the price list — often an old price on the POS.`], kitchen_removed: ['Items taken back from the kitchen', 'Items removed after they were sent to the kitchen.'] };
  const fits = KINDS.filter((k) => (k === 'kitchen_removed' ? D.food : k !== 'parking_no_charge'));
  const needs = ['A drawer opened with no sale — the POS does not record a "no sale" opening.', 'Sales outside opening hours — no opening hours are stored.', 'A void after the receipt printed — receipt prints are not recorded.',
    ...(D.food ? ['A table closed with no payment — the POS does not record it apart from a credit or room-charge sale.'] : ['An item removed from the basket before payment — only whole voided sales are recorded.']),
    'A refund with no original sale — not possible: every refund is recorded on its sale.'];
  X.loss ||= JSON.parse(JSON.stringify(DEFAULTS));
  const lossView = () => ({ settings: X.loss, defaults: DEFAULTS, limits: LIMITS, kinds: fits.map((k) => ({ kind: k, label: LABELS[k][0], hint: LABELS[k][1] })), needs_data: needs, business_type: type });
  r('GET', '/api/loss-alerts/settings', () => (D.isOwner ? lossView() : status(403, { error: 'Only the owner can change loss-prevention alerts.' })));
  r('PUT', '/api/loss-alerts/settings', ({ body }) => { const s = body.settings || body;
    X.loss = { ...DEFAULTS, ...s, kinds: { ...DEFAULTS.kinds, ...(s.kinds || {}) }, recipients: { ...DEFAULTS.recipients, ...(s.recipients || {}) } };
    for (const [k, [lo, hi]] of Object.entries(LIMITS)) { const n = Number(X.loss[k]); X.loss[k] = Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : DEFAULTS[k]; }
    return lossView(); });

  // ── Credit approvals: who confirms sales on account at each branch (the owner chooses) ────────────────────────────
  X.approvers ||= { on: false, branches: {} };
  r('GET', '/api/credit/approvers', () => ({ rule: X.approvers, branches: D.branches.map((b) => ({ id: b.id, name: b.name })).sort((a, b) => a.name.localeCompare(b.name)),
    staff: D.users.filter((u) => u.status === 'active').map((u) => ({ id: u.id, name: u.name, role: u.role_name, branch_ids: u.branch_id ? [u.branch_id] : [] })) }));
  r('PUT', '/api/credit/approvers', ({ body }) => { X.approvers = { on: !!body.on, branches: body.branches || {} }; return { rule: X.approvers }; });

  // ── Setup: the restaurant's tables (the floor plan) ──────────────────────────────────────────────────────────────
  // GET is the web POS's (_pos-shared.cjs) unless nobody answers it; adding, editing and removing a table are answered here.
  {
    const tableOut = (t) => ({ ...t, status: t.active === false ? 'inactive' : 'active', slot_type: t.slot_type || 'dining', pos_x: t.pos_x ?? null, pos_y: t.pos_y ?? null });
    if (!elsewhere('/api/tables')) r('GET', '/api/tables', ({ q }) => (q.branch_id ? D.tables.filter((t) => t.branch_id === q.branch_id && t.active !== false).sort((a, b) => a.sort_order - b.sort_order).map(tableOut) : status(400, { error: 'branch_id is required' })));
    r('POST', '/api/tables', ({ body }) => { const t = { id: 't' + (D.tables.length + 1), branch_id: body.branch_id, business_id: D.BIZ, name: String(body.name || '').trim(), capacity: Number(body.capacity) || 4,
      sort_order: Number(body.sort_order) || D.tables.length + 1, status: 'available', zone: body.zone || null, created_at: D.iso(D.now), slot_type: body.slot_type || 'dining' }; D.tables.push(t); return tableOut(t); });
    r('PATCH', '/api/tables/:id', ({ params, body }) => { const t = byId(D.tables, params.id); if (!t) return status(404, { error: 'Table not found' });
      for (const k of ['name', 'capacity', 'sort_order', 'zone', 'pos_x', 'pos_y']) if (body[k] !== undefined) t[k] = body[k]; return tableOut(t); });
    r('DELETE', '/api/tables/:id', ({ params }) => { const i = D.tables.findIndex((t) => t.id === params.id); if (i >= 0) D.tables.splice(i, 1); return { success: true }; });
  }

  // ── Integrations: M-Pesa STK push (the Daraja details — never a secret), payment notifications, webhooks, KRA ──────
  if (!X.mpesa) {
    const updated = D.iso(D.at(52, 11, 20));
    X.mpesa = {
      default: { configured: true, type: D.food ? 'CustomerPayBillOnline' : 'CustomerBuyGoodsOnline', shortcode: D.food ? '4078211' : '7741902', tillNumber: D.food ? null : '5523817',
        environment: 'production', keyLast4: null, secretSaved: true, passkeySaved: true, updatedAt: updated, updatedBy: D.users.find((u) => u.id === 'u-owner').name },
      own: {},
    };
    X.c2b = Object.fromEntries(D.branches.map((b) => [b.id, { enabled: false, storeNumber: null, registeredAt: null }]));
    X.hooks = D.food ? [{ id: 'wh1', url: 'https://hooks.mamalishe.demo/zaptill/orders', events: ['order.completed', 'order.voided'], status: 'active', created_at: D.iso(D.at(70, 15, 0)), updated_at: D.iso(D.at(70, 15, 0)) }]
      : [{ id: 'wh1', url: 'https://books.kijanibasket.demo/zaptill', events: ['order.completed'], status: 'active', created_at: D.iso(D.at(70, 15, 0)), updated_at: D.iso(D.at(70, 15, 0)) }];
  }
  const paysTo = (s) => (!s || !s.shortcode ? null : s.type === 'CustomerPayBillOnline' ? `Paybill ${s.shortcode}` : `Buy Goods ${s.tillNumber || s.shortcode}`);
  r('GET', '/api/mpesa/settings', () => (D.isOwner ? {
    serverEnvironment: 'production', branchTable: true, default: X.mpesa.default,
    branches: D.branches.slice().sort((a, b) => a.name.localeCompare(b.name)).map((b) => { const own = X.mpesa.own[b.id] || null; const eff = own || X.mpesa.default;
      return { id: b.id, name: b.name, status: 'active', own, uses: own ? 'own' : X.mpesa.default.configured ? 'default' : 'none', paysTo: paysTo(eff), receipt: paysTo(eff), receiptWarning: null }; }),
  } : status(403, { error: 'Only the owner can see or change the M-Pesa details.', code: 'OWNER_ONLY' })));
  const saveMpesa = (body) => ({ configured: true, type: body.type || 'CustomerPayBillOnline', shortcode: body.shortcode || null, tillNumber: body.tillNumber || body.till_number || null,
    environment: body.environment || 'production', keyLast4: null, secretSaved: !!(body.consumerSecret || body.consumer_secret) || true, passkeySaved: !!(body.passkey) || true, updatedAt: D.iso(D.now), updatedBy: D.me.name });
  r('PUT', '/api/mpesa/settings/default', ({ body }) => { X.mpesa.default = saveMpesa(body); return { ok: true, default: X.mpesa.default }; });
  r('PUT', '/api/mpesa/settings/branches/:branchId', ({ params, body }) => { X.mpesa.own[params.branchId] = saveMpesa(body); return { ok: true }; });
  r('DELETE', '/api/mpesa/settings/branches/:branchId', ({ params }) => { delete X.mpesa.own[params.branchId]; return { ok: true }; });
  r('POST', '/api/mpesa/settings/test', ({ body }) => { const own = body && body.branch_id ? X.mpesa.own[body.branch_id] : null; const eff = own || X.mpesa.default;
    return { ok: true, source: own ? 'branch' : 'default', environment: eff.environment }; });
  r('GET', '/api/mpesa/c2b-settings', () => ({ serverEnvironment: 'production', table: true, licensed: true,
    branches: D.branches.slice().sort((a, b) => a.name.localeCompare(b.name)).map((b) => { const c = X.c2b[b.id]; const eff = X.mpesa.own[b.id] || X.mpesa.default;
      return { id: b.id, name: b.name, enabled: c.enabled, storeNumber: c.storeNumber, mpesaType: eff.type, stkShortcode: eff.shortcode, environment: eff.environment,
        registeredAt: c.registeredAt, registeredShortcode: c.registeredAt ? eff.shortcode : null, registeredEnvironment: c.registeredAt ? eff.environment : null, lastError: null }; }) }));
  r('PUT', '/api/mpesa/c2b-settings/branches/:branchId', ({ params, body }) => { Object.assign(X.c2b[params.branchId], { enabled: !!body.enabled, storeNumber: body.store_number || null }); return { ok: true }; });
  r('POST', '/api/mpesa/c2b-settings/branches/:branchId/register', ({ params }) => { X.c2b[params.branchId].registeredAt = D.iso(D.now); const eff = X.mpesa.own[params.branchId] || X.mpesa.default; return { shortcode: eff.shortcode, environment: eff.environment }; });
  r('POST', '/api/mpesa/c2b-settings/branches/:branchId/test-payment', () => ({ amount: 1 }));
  r('GET', '/api/webhooks', () => X.hooks.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)));
  r('POST', '/api/webhooks', ({ body }) => { if (!String(body.url || '').trim()) return status(400, { error: 'url is required' });
    const h = { id: 'wh' + (X.hooks.length + 1), url: body.url.trim(), events: body.events || ['order.completed'], status: 'active', created_at: D.iso(D.now), updated_at: D.iso(D.now) };
    X.hooks.push(h); return { ...h, secret: 'whsec_' + '•'.repeat(24) }; });
  r('PATCH', '/api/webhooks/:id', ({ params, body }) => { const h = byId(X.hooks, params.id); if (!h) return status(404, { error: 'Webhook not found' });
    for (const k of ['url', 'events', 'status']) if (body[k] !== undefined) h[k] = body[k]; h.updated_at = D.iso(D.now); return h; });
  r('DELETE', '/api/webhooks/:id', ({ params }) => { X.hooks = X.hooks.filter((h) => h.id !== params.id); return { success: true }; });
  r('GET', '/api/webhooks/:id/deliveries', ({ params }) => {
    const recent = D.orders.filter((o) => o.status === 'completed').slice(-8).reverse();
    return recent.map((o, i) => ({ id: `wd-${params.id}-${i}`, event: 'order.completed', response_status: 200, response_body: '{"ok":true}', attempt_count: 1, delivered_at: o.created_at, created_at: o.created_at }));
  });
  r('POST', '/api/webhooks/:id/test', () => ({ success: true, status: 200 }));
  X.etims ||= Object.fromEntries(D.branches.map((b) => [b.id, null]));
  r('GET', '/api/etims/config', ({ q }) => ({ enabled: false, taxPin: D.business.tax_pin, onboarded: false, config: X.etims[q.branch_id] || null }));
  r('GET', '/api/etims/status', ({ q }) => ({ config: X.etims[q.branch_id] ? { status: X.etims[q.branch_id].status, environment: X.etims[q.branch_id].environment, mode: X.etims[q.branch_id].mode, registered_at: null } : null, counts: {} }));
  r('GET', '/api/etims/invoices', () => []);
  r('PUT', '/api/etims/config', ({ body }) => { X.etims[body.branch_id] = { branch_id: body.branch_id, environment: body.environment || 'sandbox', mode: body.mode || 'oscu', bhf_id: body.bhf_id || null,
    device_serial: body.device_serial || null, sdc_id: null, status: 'pending', registered_at: null }; return { ok: true }; });

  // ── Branding per branch and the customer screen ─────────────────────────────────────────────────────────────────
  X.branchBrand ||= {};
  r('GET', '/api/business/branding/branches', () => ({ themes_enabled: true, limits: { line_max: 42, line_narrow: 32, max_lines: 4, max_chars: 160 },
    branches: D.branches.slice().sort((a, b) => a.name.localeCompare(b.name)).map((b) => { const o = X.branchBrand[b.id] || {};
      return { branch_id: b.id, name: b.name, is_main: !!b.is_main, theme_id: o.theme_id ?? null, accent_hex: o.accent_hex ?? null, receipt_footer: o.receipt_footer ?? null, updated_at: o.updated_at ?? null }; }) }));
  r('PATCH', '/api/business/branding/branches/:branchId', ({ params, body }) => { X.branchBrand[params.branchId] = { ...(X.branchBrand[params.branchId] || {}), ...body, updated_at: D.iso(D.now) }; return { success: true }; });
  r('DELETE', '/api/business/branding/branches/:branchId', ({ params }) => { delete X.branchBrand[params.branchId]; return { success: true }; });
  X.screen ||= { slides: [], seconds: 8 };
  // Branding (business.ts GET/PUT /branding): the same answer as core.cjs (the logo as a data: logo_png, which the menu's
  // chip and the Branding tab both show), but a saved change is kept.
  {
    let png = null;
    try { const f = require('path').resolve(__dirname, '../../../public', String(D.business.logo_url || '').replace(/^\//, ''));
      png = 'data:image/png;base64,' + require('fs').readFileSync(f).toString('base64'); } catch { /* no logo file */ }
    X.branding ||= { accent_hex: D.business.accent, logo_png: png, logo_receipt: null, receipt_logo_enabled: true, theme_id: 'teal',
      primary_hex: D.business.accent, secondary_hex: null, logo_url: D.business.logo_url, themes_enabled: true };
    r('GET', '/api/business/branding', () => ({ ...X.branding, updated_at: D.business.updated_at, brand_colours_editable: D.isOwner }));
    r('PUT', '/api/business/branding', ({ body }) => { Object.assign(X.branding, body); Object.assign(D.ext.branding ||= {}, body); return { business_id: D.BIZ, ...X.branding }; });
  }
  r('GET', '/api/business/customer-screen', () => ({ ...X.screen, editable: D.isOwner, licensed: true }));
  r('PUT', '/api/business/customer-screen', ({ body }) => { X.screen = { slides: body.slides || [], seconds: Number(body.seconds) || 8 }; return X.screen; });

  // ── Branches: the main branch moves; a new branch is ZapTill's to add ───────────────────────────────────────────
  r('POST', '/api/branches', () => status(403, { error: 'Branch creation is managed by ZapTill agents. Contact ZapTill to add a branch.', code: 'BRANCH_CREATION_RESTRICTED' }));
  r('PUT', '/api/branches/:id/set-main', ({ params }) => { D.branches.forEach((b) => { b.is_main = b.id === params.id; }); return byId(D.branches, params.id); });
};
