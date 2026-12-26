/**
 * /api/admin — SwiftPOS Admin Portal Routes
 * ─────────────────────────────────────────────────────────────────────────────
 * Internal ops dashboard for SwiftPOS agents to manage the client fleet.
 * Auth: separate admin JWT (see middleware/adminAuth.ts).
 *
 * ROUTES
 * ──────
 * Auth
 *   POST   /api/admin/auth/login
 *   POST   /api/admin/auth/logout
 *   GET    /api/admin/auth/me
 *   POST   /api/admin/auth/change-password
 *
 * Fleet
 *   GET    /api/admin/fleet/stats          — dashboard KPI cards
 *   GET    /api/admin/fleet/health         — all businesses with health scores
 *
 * Clients
 *   GET    /api/admin/clients              — paginated client list
 *   POST   /api/admin/clients             — create new business (agent onboarding)
 *   GET    /api/admin/clients/:id          — full client detail
 *   PATCH  /api/admin/clients/:id          — update business profile
 *   POST   /api/admin/clients/:id/suspend
 *   POST   /api/admin/clients/:id/activate
 *
 * Features (feature_flags)
 *   GET    /api/admin/clients/:id/features
 *   PATCH  /api/admin/clients/:id/features/:key
 *
 * Subscription
 *   GET    /api/admin/clients/:id/subscription
 *   POST   /api/admin/clients/:id/subscription/renew
 *
 * Billing (invoices)
 *   GET    /api/admin/clients/:id/billing
 *   POST   /api/admin/clients/:id/billing
 *   PATCH  /api/admin/clients/:id/billing/:invoiceId
 *
 * Notes
 *   GET    /api/admin/clients/:id/notes
 *   POST   /api/admin/clients/:id/notes
 *
 * Audit
 *   GET    /api/admin/audit               — admin audit log
 *
 * Plans
 *   GET    /api/admin/plans
 *
 * Admin Users (super_admin only)
 *   GET    /api/admin/team
 *   POST   /api/admin/team
 *   PATCH  /api/admin/team/:id
 */

import { Router }         from 'express';
import { sendError } from '../lib/sendError';
import { safeRouter } from '../middleware/asyncHandler';
import bcrypt             from 'bcrypt';
import crypto            from 'node:crypto'; // required by tech-token + mode-switch generators (crypto.createHmac/createHash/randomBytes)
import { supabase }       from '../lib/supabase';
import { isSeededAdminHash, SEEDED_ADMIN_MESSAGE } from '../lib/adminSeedGuard';
import { seedDefaultRolePermissions, seededRoleRows, addTypeRoles } from '../lib/defaultRolePermissions';
import { requireAdmin, requireSuperAdmin, signAdminToken, forgetAdmin, ADMIN_ROLES } from '../middleware/adminAuth';
import { notifySuperAdminsToVerify } from '../lib/adminVerifyNotice';   // A507
import { setOwnerPassword } from '../lib/passwordReset';          // A495: the reset revokes the owner's sessions
import { sendEmailChecked } from '../lib/mailer';                 // A495: the old address hears of an email change
import { ownerEmailChangedEmail } from '../lib/accessEmails';      // …in the owner's language (multilingual)
import { ownerLanguageOf } from '../lib/noticeLanguage';
import { isOwnerRoleName } from '../lib/ownerRole';
import { adminInputProblems, stripSecretColumns, renewYears, INVOICE_STATUSES, MODE_SWITCH_TARGETS } from '../lib/adminRules';   // A495
import { signTechToken, generateRevealCode } from '../lib/techToken';
import { makeCode, hashCode, expiryFromNow } from '../lib/enrolCode';
import { resolveOwnerUserId } from '../lib/ownerBusiness';
import { listDesktopReleasesOrStale } from '../lib/desktopReleases';
import { readSecondLanguage, setSecondLanguage } from '../lib/secondLanguage';   // owner 2026-12-21: ZapTill sets the language
import { ownerSetsFeature, alwaysOnFeature } from './controls';        // A490; A604 alwaysOnFeature
import { checkApprovableVersion } from '../lib/desktopVersionApproval';   // A493: the admin approves till updates
import { startTrialIfEligible, readTrial, trialPhase, planLabel, planLabelsFor } from '../lib/cloudTrial';   // A569
import { enrolRefusal, forgetStanding, readCloudFacts, cloudStanding, gatedBusinessIds, standingView, type CloudStanding,
  CLOUD_BACKUP_FLAG, DESKTOP_UPDATES_FLAG, desktopOnlyView, desktopOnlyCutoffAt, cutoffPhase } from '../lib/cloudPlan';   // A581, A584, A601
import { newBranchPremium, themesFreeFor, THEMES_FREE_FLAG } from '../lib/branchBilling';   // A617: a new branch on the free-Themes deal
import { cleanSubdomain, subdomainProblem } from '@zaptill/core/tenantHost';   // A378: a client's own sign-in address
import { signInAddress, tenantRootDomain } from '../lib/tenant';
import { cleanPhone } from '@zaptill/core/support';   // 0.6.35 (A384): a tech's number
import { alertChannels, notifyRendered, alertLinks } from '../lib/alertNotify';   // A383: the watchdog's channels
import { renderMessage, alertsUrl, eatStamp } from '../lib/alertFormat';            // A592: the test alert laid out
import { digestCounters, recentSignInFailures, recentSyncAttempts } from '../lib/watchdogCounters';   // A392
import { syncRefusalHint } from '../lib/watchdogRules';   // A392
import { readAlertSettings, saveAlertSettings } from '../lib/adminAlerts';   // A589
import { ALERT_CATEGORIES, DEFAULT_ALERT_SETTINGS, normalizeAlertSettings, DIGEST_TIME_RE } from '../lib/adminAlertPolicy';   // A589
import { otpGate, readOtpSettings, startTotpSetup, confirmTotpSetup, useEmailCodes, otpDisabled, trustValid } from '../lib/loginOtp';   // A391

const router = safeRouter();

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function writeAdminAudit(params: {
  adminId:      string;
  adminEmail:   string;
  action:       string;
  resource?:    string;
  businessId?:  string;
  businessName?: string;
  before?:      object;
  after?:       object;
  reason?:      string;
  ip?:          string;
}) {
  await supabase.from('admin_audit_log').insert({
    admin_id:      params.adminId,
    admin_email:   params.adminEmail,
    action:        params.action,
    resource:      params.resource ?? null,
    business_id:   params.businessId ?? null,
    business_name: params.businessName ?? null,
    before_data:   params.before ?? null,
    after_data:    params.after ?? null,
    reason:        params.reason ?? null,
    ip_address:    params.ip ?? null,
  });
}

/** Compute a 0–100 health score for a business based on activity signals. */
function computeHealthScore(data: {
  hasActiveSub:      boolean;
  lastOrderAt:       string | null;
  staffCount:        number;
  productCount:      number;
  ordersThisMonth:   number;
  branchCount:       number;
}): number {
  let score = 0;
  if (data.hasActiveSub) score += 25;

  if (data.lastOrderAt) {
    const daysSince = (Date.now() - new Date(data.lastOrderAt).getTime()) / 86400000;
    if (daysSince <= 7)  score += 25;
    else if (daysSince <= 30) score += 12;
  }

  if (data.staffCount > 1)         score += 15;
  else if (data.staffCount === 1)  score += 8;
  if (data.productCount > 0)       score += 10;
  if (data.ordersThisMonth > 100)  score += 15;
  else if (data.ordersThisMonth > 20) score += 8;
  if (data.branchCount > 1)        score += 10;

  return Math.min(score, 100);
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────

// A495: an unknown email still pays for one bcrypt comparison (cost 12, like a real hash).
const DUMMY_ADMIN_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

router.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    res.status(400).json({ error: 'email and password are required' });
    return;
  }

  const adminEmail = email.toLowerCase().trim();
  let { data: admin, error: adminErr } = await supabase
    .from('admin_users')
    .select('id, email, name, password_hash, role, is_active, otp_method, otp_totp_secret, otp_version')
    .eq('email', adminEmail)
    .single();
  // A391: a cloud deployed before migration 119 ran must still let the admin in (the code is then by email, version 1).
  if (adminErr && /otp_/.test(adminErr.message ?? '')) {
    console.error('[admin] sign-in without the OTP columns — apply migration 119:', adminErr.message);
    ({ data: admin } = await supabase
      .from('admin_users')
      .select('id, email, name, password_hash, role, is_active')
      .eq('email', adminEmail)
      .single() as any);
  }

  if (!admin || !admin.is_active) {
    // A495: the same bcrypt work as a real account, so the answer's timing does not tell which emails are admins.
    await bcrypt.compare(String(password), DUMMY_ADMIN_HASH);
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  // Audit C4. This account's bcrypt hash is published in the repository and in
  // whatever tutorial it came from, so its password is public. Migration 48
  // disables the row, but a database that never ran migration 48 would still
  // accept it — so refuse here too, where the row is already in hand.
  //
  // Checked BEFORE bcrypt.compare deliberately: the point is that the password
  // is known, so whether the caller supplied it correctly is beside the point.
  if (isSeededAdminHash(admin.password_hash)) {
    console.error(`[admin] refused login for ${admin.email}: seeded default credential (audit C4)`);
    res.status(403).json({ error: SEEDED_ADMIN_MESSAGE, code: 'seeded_default_credential' });
    return;
  }

  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  // A391: every admin enters a one-time code (emailed, or from their authenticator app) — mandatory.
  const gate = await otpGate({
    kind: 'admin', id: admin.id, email: admin.email, name: admin.name,
    method: (admin as any).otp_method, secret: (admin as any).otp_totp_secret, version: (admin as any).otp_version,
  }, req.body);
  if (gate.ok === false) { res.status(gate.status).json(gate.body); return; }
  // A495: the gate lets a person in WITHOUT a code when the code table is missing (it must never lock a shop out). The
  // admin portal is not a shop: an admin is let in only by a checked code, a remembered browser, or the operator's
  // explicit LOGIN_OTP=off — anything else is refused, never waved through.
  const codeChecked = !!gate.pass || otpDisabled()
    || trustValid(req.body?.otp_trust, 'admin', admin.id, Number((admin as any).otp_version ?? 1));
  if (!codeChecked) {
    console.error(`[admin] refused sign-in for ${admin.email}: the sign-in code could not be checked (is migration 119 applied?)`);
    res.status(503).json({ error: 'Sign-in codes are unavailable right now, so the admin portal cannot sign you in. Try again shortly.', code: 'ADMIN_OTP_UNAVAILABLE' });
    return;
  }

  await supabase
    .from('admin_users')
    .update({ last_login_at: new Date().toISOString() })
    .eq('id', admin.id);

  const token = signAdminToken({ adminId: admin.id, email: admin.email, role: admin.role });

  await writeAdminAudit({
    adminId: admin.id, adminEmail: admin.email,
    action: 'admin.login', resource: 'auth', ip: req.ip,
  });

  res.json({
    token,
    admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
    ...(gate.trust ? { otp_trust: gate.trust } : {}),
  });
});

// ── A391: my sign-in code — email (default) or an authenticator app ─────────────────────────────────────────────────
router.get('/auth/otp', requireAdmin, async (req, res) => {
  const s = await readOtpSettings('admin', req.adminId);
  if (!s) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(s);
});

router.post('/auth/otp/totp/start', requireAdmin, async (req, res) => {
  res.json(startTotpSetup('admin', req.adminId, req.adminEmail));
});

router.post('/auth/otp/totp/confirm', requireAdmin, async (req, res) => {
  const r = await confirmTotpSetup('admin', req.adminId, req.body?.setup_token, req.body?.code);
  if (r.ok === false) { res.status(r.status).json({ error: r.error }); return; }
  await writeAdminAudit({ adminId: req.adminId, adminEmail: req.adminEmail, action: 'admin.otp_authenticator_on', resource: 'auth', ip: req.ip });
  res.json({ method: 'totp' });
});

router.post('/auth/otp/email', requireAdmin, async (req, res) => {
  const err = await useEmailCodes('admin', req.adminId);
  if (err) { res.status(500).json({ error: 'Could not save — is migration 119 applied?' }); return; }
  await writeAdminAudit({ adminId: req.adminId, adminEmail: req.adminEmail, action: 'admin.otp_email', resource: 'auth', ip: req.ip });
  res.json({ method: 'email' });
});

router.get('/auth/me', requireAdmin, async (req, res) => {
  const { data } = await supabase
    .from('admin_users')
    .select('id, email, name, role, last_login_at')
    .eq('id', req.adminId)
    .single();
  if (!data) { res.status(404).json({ error: 'Not found' }); return; }
  res.json(data);
});

router.post('/auth/change-password', requireAdmin, async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!new_password || new_password.length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters' });
    return;
  }

  const { data: admin } = await supabase
    .from('admin_users').select('password_hash').eq('id', req.adminId).single();
  if (!admin) { res.status(404).json({ error: 'Not found' }); return; }

  const ok = await bcrypt.compare(current_password, admin.password_hash);
  if (!ok) { res.status(400).json({ error: 'Current password is incorrect' }); return; }

  const hash = await bcrypt.hash(new_password, 12);
  await supabase.from('admin_users')
    .update({ password_hash: hash, updated_at: new Date().toISOString() })
    .eq('id', req.adminId);

  await writeAdminAudit({ adminId: req.adminId, adminEmail: req.adminEmail, action: 'admin.change_password', resource: 'auth' });
  res.json({ success: true });
});

// ─── FLEET ────────────────────────────────────────────────────────────────────

router.get('/fleet/stats', requireAdmin, async (req, res) => {
  const [
    { count: total },
    { count: active },
    { count: suspended },
    { count: newThisMonth },
  ] = await Promise.all([
    supabase.from('businesses').select('*', { count: 'exact', head: true }),
    supabase.from('businesses').select('*', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('businesses').select('*', { count: 'exact', head: true }).eq('status', 'suspended'),
    supabase.from('businesses').select('*', { count: 'exact', head: true })
      .gte('created_at', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
  ]);

  // Revenue MTD from completed invoices
  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const { data: invoices } = await supabase
    .from('invoices')
    .select('amount')
    .eq('status', 'paid')
    .gte('paid_at', startOfMonth);
  const revenueMtd = (invoices ?? []).reduce((s: number, i: any) => s + Number(i.amount), 0);

  // Recent signups (last 5)
  const { data: recent } = await supabase
    .from('businesses')
    .select('id, name, type, status, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  res.json({
    total:        total ?? 0,
    active:       active ?? 0,
    suspended:    suspended ?? 0,
    new_this_month: newThisMonth ?? 0,
    revenue_mtd:  revenueMtd,
    recent_signups: recent ?? [],
  });
});

router.get('/fleet/health', requireAdmin, async (req, res) => {
  // ── Rewritten to use bulk queries instead of N+1 per-business queries ──────
  // Old approach: 6 Supabase calls per business = 60 calls for 10 clients.
  // New approach: 7 bulk queries total regardless of client count.

  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  const [
    { data: businesses, error },
    { data: staffRows },
    { data: productRows },
    { data: branchRows },
    { data: subRows },
    { data: lastOrderRows },
    { data: mtdOrderRows },
  ] = await Promise.all([
    supabase.from('businesses').select('id, name, type, status, currency, created_at').order('created_at', { ascending: false }),
    supabase.from('users').select('business_id').eq('status', 'active'),
    supabase.from('products').select('business_id').eq('status', 'active'),
    supabase.from('branches').select('business_id').eq('status', 'active'),
    supabase.from('subscriptions').select('business_id, status, expires_at').eq('status', 'active'),
    supabase.from('orders').select('business_id, created_at').eq('status', 'completed').gte('created_at', new Date(Date.now() - 90 * 86400000).toISOString()).order('created_at', { ascending: false }),
    supabase.from('orders').select('business_id').eq('status', 'completed').gte('created_at', startOfMonth),
  ]);

  if (error) { sendError(res, error); return; }

  // Build lookup maps from bulk results
  const staffCount:   Record<string, number> = {};
  const productCount: Record<string, number> = {};
  const branchCount:  Record<string, number> = {};
  const subMap:       Record<string, any>    = {};
  const lastOrderMap: Record<string, string> = {};
  const mtdCount:     Record<string, number> = {};

  (staffRows    ?? []).forEach((r: any) => { staffCount[r.business_id]   = (staffCount[r.business_id]   ?? 0) + 1; });
  (productRows  ?? []).forEach((r: any) => { productCount[r.business_id] = (productCount[r.business_id] ?? 0) + 1; });
  (branchRows   ?? []).forEach((r: any) => { branchCount[r.business_id]  = (branchCount[r.business_id]  ?? 0) + 1; });
  (subRows      ?? []).forEach((r: any) => { subMap[r.business_id]       = r; });
  (mtdOrderRows ?? []).forEach((r: any) => { mtdCount[r.business_id]     = (mtdCount[r.business_id]     ?? 0) + 1; });

  // Last order per business — rows are already ordered desc so first match wins
  (lastOrderRows ?? []).forEach((r: any) => {
    if (!lastOrderMap[r.business_id]) lastOrderMap[r.business_id] = r.created_at;
  });

  const enriched = (businesses ?? []).map((biz: any) => {
    const sc = staffCount[biz.id]   ?? 0;
    const pc = productCount[biz.id] ?? 0;
    const bc = branchCount[biz.id]  ?? 0;
    const om = mtdCount[biz.id]     ?? 0;
    const sub = subMap[biz.id]      ?? null;
    const lastOrder = lastOrderMap[biz.id] ?? null;

    const health = computeHealthScore({
      hasActiveSub:    !!sub,
      lastOrderAt:     lastOrder,
      staffCount:      sc,
      productCount:    pc,
      ordersThisMonth: om,
      branchCount:     bc,
    });

    return {
      ...biz,
      staff_count:       sc,
      product_count:     pc,
      branch_count:      bc,
      subscription:      sub,
      last_order_at:     lastOrder,
      orders_this_month: om,
      health_score:      health,
    };
  });

  res.json(enriched);
});

// ─── CLIENTS ──────────────────────────────────────────────────────────────────

const VALID_TYPES = ['restaurant','cafe','retail','minimart','parking','petrol_station','other'] as const;

// GET /api/admin/migrations — A154: read-only migration status for the admin panel.
// Reads the two meta tables migrate.mjs maintains: schema_migration_runs (one row per
// run, running → success/failed/noop) and schema_migrations (one row per applied
// version). No schema change — both tables already exist in prod, created idempotently
// by the migrate tool. Service-role read, admin-gated.
router.get('/migrations', requireAdmin, async (_req, res) => {
  const { data: runs, error: rErr } = await supabase
    .from('schema_migration_runs')
    .select('id, started_at, finished_at, status, environment, git_sha, triggered_by, planned, applied, applied_versions, failed_version, error')
    .order('started_at', { ascending: false })
    .limit(50);
  if (rErr) { sendError(res, rErr); return; }

  const { data: applied, error: aErr } = await supabase
    .from('schema_migrations')
    .select('version');
  if (aErr) { sendError(res, aErr); return; }

  const versions = (applied ?? []).map((r: { version: string }) => r.version);
  // "Current" = the highest numeric-prefixed version (e.g. 96_orders_voided_by_fk).
  const numeric = versions
    .filter((v: string) => /^\d+/.test(v))
    .sort((a: string, b: string) => parseInt(a, 10) - parseInt(b, 10));
  const current = numeric.length ? numeric[numeric.length - 1] : null;

  res.json({ current_version: current, total_applied: versions.length, runs: runs ?? [] });
});

// POST /api/admin/clients — agent-created business onboarding
// Creates Supabase auth user + business + branch + default roles + owner user row
router.post('/clients', requireAdmin, async (req, res) => {
  const {
    businessName, businessType, ownerName, ownerEmail, ownerPassword,
    phone, currency = 'KES', vatRate = 16,
    branchName = 'Main Branch', branchAddress,
  } = req.body;

  if (!businessName?.trim())  { res.status(400).json({ error: 'businessName is required' }); return; }
  if (!businessType)           { res.status(400).json({ error: 'businessType is required' }); return; }
  if (!ownerEmail?.trim())    { res.status(400).json({ error: 'ownerEmail is required' }); return; }
  if (!ownerPassword || ownerPassword.length < 8) {
    res.status(400).json({ error: 'ownerPassword must be at least 8 characters' }); return;
  }

  const normalizedType = (businessType as string).toLowerCase().replace(/\s+/g, '_');
  if (!VALID_TYPES.includes(normalizedType as typeof VALID_TYPES[number])) {
    res.status(400).json({ error: `Invalid type. Must be one of: ${VALID_TYPES.join(', ')}` }); return;
  }
  const inputProblem = adminInputProblems({ currency, vat_rate: vatRate });   // A495
  if (inputProblem) { res.status(400).json({ error: inputProblem }); return; }

  try {
    // 1. Create Supabase auth user for the owner
    const { data: authData, error: authErr } = await supabase.auth.admin.createUser({
      email:          ownerEmail.trim(),
      password:       ownerPassword,
      email_confirm:  true,
    });
    if (authErr) { sendError(res, authErr, { status: 400, message: 'Auth creation failed' }); return; }
    const supabaseUserId = authData.user.id;

    // 2. Create business
    const { data: business, error: bErr } = await supabase
      .from('businesses')
      .insert({
        name:       businessName.trim(),
        type:       normalizedType,
        owner_name: ownerName?.trim() || ownerEmail.split('@')[0],
        phone:      phone?.trim() || null,
        email:      ownerEmail.trim(),
        vat_rate:   Number(vatRate),
        currency:   String(currency).toUpperCase(),
        owner_id:   supabaseUserId,
        status:     'active',
      })
      .select()
      .single();
    if (bErr) throw bErr;

    // 3. Create main branch
    const { data: branch, error: brErr } = await supabase
      .from('branches')
      .insert({
        business_id: business.id,
        name:        branchName.trim(),
        address:     branchAddress?.trim() || null,
        is_main:     true,
        status:      'active',
      })
      .select()
      .single();
    if (brErr) throw brErr;

    // 4. Seed default roles — A514: the owner's role and every built-in role for this type (shared BUILT_IN_ROLES).
    // business_id: seededRoleRows sets it on every row (lib/defaultRolePermissions.ts)
    const { data: roles, error: rErr } = await supabase
      .from('roles')
      .insert(seededRoleRows(business.id, 'owner', normalizedType))
      .select();
    if (rErr) throw rErr;

    // 4b. Grant default permissions to the seeded roles (otherwise roles are
    // created with zero rights — empty roles screen, no staff access).
    await seedDefaultRolePermissions(roles);

    // 5. Create owner user row in users table
    const ownerRole = roles.find(r => isOwnerRoleName(r.name)) ?? roles[0];   // A495: lib/ownerRole.ts decides
    const { data: ownerUser, error: uErr } = await supabase
      .from('users')
      .insert({
        business_id:          business.id,
        name:                 ownerName?.trim() || ownerEmail.split('@')[0],
        email:                ownerEmail.trim(),
        role_id:              ownerRole?.id ?? null,
        status:               'active',
        must_change_password: true,
      })
      .select()
      .single();
    if (uErr) throw uErr;

    // 6. Link owner to main branch
    await supabase.from('user_branches').insert({ user_id: ownerUser.id, branch_id: branch.id });

    // 7. Onboarding progress
    await supabase.from('onboarding_progress').insert({
      business_id:           business.id,
      business_profile_done: true,
      staff_added_done:      false,
      owner_pin_set:         false,
    });

    // 8. Auto-create trial subscription (30 days) — the legacy plans model: only when a plan named like "trial" exists
    // (none does today). A569: the client's CLOUD trial is not a plan — it starts with the first desktop licence
    // (lib/cloudTrial.ts, POST /clients/:id/branches/:branchId/licence) and lives on the web-access fields.
    const { data: trialPlan } = await supabase
      .from('plans').select('id').ilike('name', 'trial').single();
    if (trialPlan) {
      await supabase.from('subscriptions').insert({
        business_id: business.id,
        plan_id:     trialPlan.id,
        status:      'trial',
        starts_at:   new Date().toISOString(),
        expires_at:  new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
    }

    // Audit log
    await writeAdminAudit({
      adminId:    req.adminId,
      adminEmail: req.adminEmail,
      action:     'create_client',
      businessId: business.id,
      resource:   'business',
    });

    // A507: an agent's new client — its tax and money settings go to the super admins to verify.
    notifySuperAdminsToVerify({ who: (req as any).adminEmail, role: (req as any).adminRole, what: 'Created a client', client: business.name,
      changes: [{ field: 'Business type', after: normalizedType }, { field: 'Currency', after: String(currency).toUpperCase() },
        { field: 'VAT rate %', after: Number(vatRate) }] });
    res.status(201).json({ business, branch, ownerUserId: ownerUser.id });

  } catch (err: any) {
    console.error('[admin/create-client]', err);
    sendError(res, err, { message: 'Client creation failed' });
  }
});

const BILLING_FILTERS = new Set(['due', 'unpaid', 'locked', 'no_expiry', 'expiring', 'lapsed', 'not_interested', 'off']);
/** A584: the client list's billing filter. A587: "Not interested" and "Web access off" have their own (not under Locked). */
export function billingFilterMatch(filter: string, s: CloudStanding): boolean {
  const locked = s.state === 'locked' || s.state === 'ended';
  if (filter === 'due' || filter === 'expiring') return !s.syncRefused && s.state === 'active' && s.daysLeft !== null && s.daysLeft <= 14;
  if (filter === 'unpaid') return s.state === 'unpaid';
  if (filter === 'locked') return locked;
  if (filter === 'not_interested') return s.state === 'not_interested';
  if (filter === 'off') return s.state === 'off';
  if (filter === 'lapsed') return s.state === 'unpaid' || locked;
  if (filter === 'no_expiry') return s.state === 'no_expiry' || s.state === 'no_date';
  return true;
}

router.get('/clients', requireAdmin, async (req, res) => {
  const { search, status, type, expiry, limit = '50', offset = '0' } = req.query as Record<string, string>;

  // A584 (A581's filter widened): due (in the next 14 days) / unpaid (within the 7 days) / locked / no expiry set.
  // A581's names still answer: expiring = due, lapsed = unpaid or locked.
  let onlyIds: string[] | null = null;
  if (expiry && BILLING_FILTERS.has(expiry)) {
    const now = Date.now();
    const facts = await readCloudFacts(await gatedBusinessIds().catch(() => [])).catch(() => new Map());
    onlyIds = [...facts.entries()].filter(([, f]) => !f.suspended && billingFilterMatch(expiry, cloudStanding(f, now))).map(([id]) => id);
    if (!onlyIds.length) { res.json({ clients: [], total: 0 }); return; }
  }
  // A601: "Desktop only" — every business the billing rules do not concern, or concern as not_on_plan (no plan, no date,
  // no trial, no web access): the ones the desktop-only cut-off (DESKTOP_ONLY_CUTOFF_AT) is about.
  if (expiry === 'desktop_only') {
    const now = Date.now();
    const governed = await readCloudFacts(await gatedBusinessIds().catch(() => [])).catch(() => new Map());
    const notDesktop = new Set([...governed.entries()].filter(([, f]) => !cloudStanding(f, now).desktopOnly.is).map(([id]) => id));
    const { data: all, error: allErr } = await supabase.from('businesses').select('id').limit(10000);
    if (allErr) { sendError(res, allErr); return; }
    onlyIds = ((all ?? []) as Array<{ id: string }>).map((b) => b.id).filter((id) => !notDesktop.has(id));
    if (!onlyIds.length) { res.json({ clients: [], total: 0, cutoff: cutoffView() }); return; }
  }

  let query = supabase
    .from('businesses')
    .select('id, name, type, status, currency, phone, email, created_at, suspended_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .limit(parseInt(limit))
    .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1);

  if (status) query = query.eq('status', status);
  if (type)   query = query.eq('type', type);
  if (search) query = query.ilike('name', `%${search}%`);
  if (onlyIds) query = query.in('id', onlyIds);

  const { data, count, error } = await query;
  if (error) { sendError(res, error); return; }
  // A569: each client's plan in words — Desktop / Cloud trial / Cloud trial ended / Cloud / No licence yet.
  const rows = (data ?? []) as Array<{ id: string }>;
  const labels = await planLabelsFor(rows.map((r) => r.id)).catch(() => new Map<string, string>());
  // A584: where each client stands — "Due in 5 days" / "Unpaid 3 days (locks in 4 days)" / "Locked 2 days" /
  // "No expiry set" (null: nothing to bill).
  const now = Date.now();
  const facts = await readCloudFacts(rows.map((r) => r.id)).catch(() => new Map());
  const cloud = (id: string) => {
    const f = facts.get(id);
    if (!f) return null;
    const s = cloudStanding(f, now);
    return s.gated || s.state === 'no_expiry' || s.state === 'off' ? standingView(s) : null;
  };
  // A601: a desktop-only client's cut-off phase (notice / backup off / exempt), null for every other client.
  const desktopOnly = (id: string) => { const f = facts.get(id); return f && !f.suspended ? desktopOnlyView(cloudStanding(f, now).desktopOnly) : null; };
  res.json({ clients: rows.map((r) => ({ ...r, plan_label: labels.get(r.id) ?? null, cloud: cloud(r.id), desktop_only: desktopOnly(r.id) })),
    total: count ?? 0, cutoff: cutoffView() });
});

/** A601: the desktop-only cut-off as set on this cloud (DESKTOP_ONLY_CUTOFF_AT): its date and where it stands now. */
function cutoffView(): { at: string | null; phase: 'none' | 'notice' | 'cut' } {
  const at = desktopOnlyCutoffAt();
  return { at, phase: cutoffPhase(at, Date.now()) };
}

router.get('/clients/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;

  const [
    { data: biz },
    { data: branches },
    { count: staffCount },
    { count: productCount },
    { data: sub },
    { data: plan },
    { data: recentOrders },
    { data: flags },
  ] = await Promise.all([
    supabase.from('businesses').select('*').eq('id', id).single(),
    supabase.from('branches').select('id, name, is_main, status, city').eq('business_id', id),
    supabase.from('users').select('*', { count: 'exact', head: true }).eq('business_id', id).eq('status', 'active'),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('business_id', id).eq('status', 'active'),
    supabase.from('subscriptions').select('*, plans(name, price, billing_cycle, features)').eq('business_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('subscriptions').select('plan_id').eq('business_id', id).maybeSingle(),
    supabase.from('orders').select('id, total, created_at, status').eq('business_id', id).order('created_at', { ascending: false }).limit(10),
    supabase.from('feature_flags').select('key, enabled, notes').eq('business_id', id),
  ]);

  if (!biz) { res.status(404).json({ error: 'Business not found' }); return; }

  const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const { data: mtdData } = await supabase
    .from('orders')
    .select('total')
    .eq('business_id', id)
    .eq('status', 'completed')
    .gte('created_at', startOfMonth);

  const revenueMtd = (mtdData ?? []).reduce((s: number, o: any) => s + Number(o.total), 0);

  // A569: the cloud trial (started with the first desktop licence), and the plan in words for the header.
  const cloudTrial = await readTrial(String(id)).catch(() => null);
  const { count: licensedBranches } = await supabase.from('branches').select('id', { count: 'exact', head: true })
    .eq('business_id', id).eq('desktop_licensed', true);
  const webHostingOn = ((flags ?? []) as Array<{ key: string; enabled: boolean }>).some((f) => f.key === 'web_hosting' && f.enabled);
  // branch-billing-clock-drift: a client with any SEPARATELY-billed branch (its own paid_until) is billed per branch, so the
  // per-branch web gate ignores this business "Web access expiry" date for those branches — the portal flags it there.
  const { data: bcp } = await supabase.from('branch_cloud_plans').select('paid_until').eq('business_id', id);
  const billedPerBranch = ((bcp ?? []) as Array<{ paid_until: string | null }>).some((r) => r.paid_until != null);

  res.json({
    ...biz,
    billed_per_branch: billedPerBranch,
    cloud_trial:   cloudTrial ? { ...cloudTrial, phase: trialPhase(cloudTrial) } : null,
    plan_label:    planLabel({ trial: cloudTrial, webHosting: webHostingOn, licensedBranches: licensedBranches ?? 0 }),
    branches:      branches ?? [],
    staff_count:   staffCount ?? 0,
    product_count: productCount ?? 0,
    subscription:  sub ?? null,
    recent_orders: recentOrders ?? [],
    revenue_mtd:   revenueMtd,
    features:      flags ?? [],
    // A601: the desktop-only cut-off for this client (null: on a plan, a trial, a date or web access) and the cloud's date.
    desktop_only:  await readCloudFacts([String(id)]).then((m) => { const f = m.get(String(id)); return f && !f.suspended ? desktopOnlyView(cloudStanding(f, Date.now()).desktopOnly) : null; }).catch(() => null),
    desktop_only_cutoff: cutoffView(),
    // A378: the full sign-in address, or null (none set, or TENANT_ROOT_DOMAIN not configured on the cloud).
    sign_in_address:    signInAddress((biz as any).subdomain),
    tenant_root_domain: tenantRootDomain() || null,
    // 0.6.35 (A384): the tech allocated to the client (their number is on the shop's Help), or null.
    support_tech: await (async () => {
      const techId = (biz as any).support_admin_id;
      if (!techId) return null;
      const { data: t } = await supabase.from('admin_users').select('id, name, phone, is_active').eq('id', techId).maybeSingle();
      return t ?? null;
    })(),
  });
});

// D2 grace window: normal (non-financial) user data is purged after this many
// months of suspension. Financial/tax records are retained separately per the
// accountant's retention policy. See docs/SUSPEND-PURGE-PLAN.md.
const PURGE_GRACE_MONTHS = 6;

/**
 * GET /api/admin/clients/:id/export — pre-purge export (Stage 1, read-only).
 * Hands back the client's NORMAL user data — the data due for deletion at the
 * 6-month grace. Financial/tax records (orders, payments, invoices, eTIMS) are
 * retained separately and are NOT included here. Secrets (password/PIN hashes)
 * are stripped. Nothing is deleted.
 */
// A495: super admin only — it is every customer's and staff member's personal data in one file.
router.get('/clients/:id/export', requireAdmin, requireSuperAdmin, async (req: any, res) => {
  const { id } = req.params;
  const { data: business } = await supabase.from('businesses').select('*').eq('id', id).single();
  if (!business) { res.status(404).json({ error: 'Not found' }); return; }

  const [branches, products, categories, customers, staffRaw] = await Promise.all([
    supabase.from('branches').select('*').eq('business_id', id),
    supabase.from('products').select('*').eq('business_id', id),
    supabase.from('categories').select('*').eq('business_id', id),
    supabase.from('customers').select('*').eq('business_id', id),
    supabase.from('users').select('*').eq('business_id', id),
  ]);

  // A495: every secret column goes — password / PIN / override-PIN hashes, the authenticator secret, its version, tokens,
  // reveal codes (lib/adminRules.ts stripSecretColumns), on every table exported, not only staff.
  const strip = (rows: any[] | null | undefined) => (rows ?? []).map((r) => stripSecretColumns(r));
  const staff = strip(staffRaw.data);

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.export', resource: 'business',
    businessId: id, businessName: business.name,
  });

  res.setHeader('Content-Disposition', `attachment; filename="zaptill-export-${id}.json"`);
  res.json({
    exported_at: new Date().toISOString(),
    note: 'Normal user data due for purge at the 6-month grace. Financial/tax records (orders, payments, invoices, eTIMS) are retained separately per retention policy and are not included here.',
    business:   stripSecretColumns(business),
    branches:   strip(branches.data),
    products:   strip(products.data),
    categories: strip(categories.data),
    customers:  strip(customers.data),
    staff,
  });
});

// D2 purge classification (Stage 2). See docs/SUSPEND-PURGE-PLAN.md.
//  RETAIN — never deleted at 6 months (financial / tax / audit, or retained by law).
//  REVIEW — ambiguous; the accountant/DPO must classify before any delete.
//  PURGE  — conservative set of clearly-operational data safe to delete at 6 months.
// NOTE: `branches` is intentionally NOT purged — retained `orders.branch_id`
// references it. The destructive execute is NOT built until this is signed off.
const PURGE_RETAIN_TABLES = ['orders','order_items','payments','payment_exceptions','invoices','etims_invoices','etims_branch_config','float_transactions','customer_credit_transactions','loyalty_transactions','purchase_orders','expenses','shifts','parking_sessions','clock_events','goods_received_notes','audit_log','branches'];
const PURGE_REVIEW_TABLES = ['customers','products','categories','stock','stock_movements','ingredients','suppliers','discounts','promotions','recipes'];
const PURGE_TABLES        = ['refresh_tokens','api_keys','device_enrolment_codes','notifications','onboarding_progress','mode_switch_requests','kitchen_tickets','reservations','business_days','feature_flags','roles','branch_printers','printer_stations','modifier_groups','combo_items','product_attributes','attribute_groups'];

async function countFor(table: string, businessId: string): Promise<number | null> {
  try {
    const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true }).eq('business_id', businessId);
    return error ? null : (count ?? 0);
  } catch { return null; }
}

// ─── A396: clear a client's test data, between two times ─────────────────────
// Owner, 2026-10-04: "the purge i should be able to select the date it starts and time (which the system should give
// by default) and the date and time testing stopped so that i should not purge a real sale". The work is one database
// function (migration 122, purge_test_data) — one transaction, a preview first, refusals instead of cutting a real shift
// or day in two. Menu, staff, branches, tills and settings are never touched — unless (A482, migration 132) the box
// "Also delete the whole menu" is ticked: then purge_test_menu runs the same clear AND deletes every menu row of the
// business in the same transaction, refusing while a real sale outside the window still uses the menu.

/** The window the admin sees first: from when the client was set up to now (to the minute). */
function testWindowDefaults(createdAt: string | null | undefined): { from: string; to: string } {
  const now = new Date(); now.setSeconds(0, 0);
  const from = createdAt ? new Date(createdAt) : new Date(now.getTime() - 7 * 86_400_000);
  from.setSeconds(0, 0);
  return { from: from.toISOString(), to: now.toISOString() };
}

/** A487: a till's sync this recent counts as "synced since testing stopped" when the window ends at about now. */
const TILL_SYNC_GRACE_MS = 10 * 60_000;

const isTime = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v));
const STOCK_MODES = new Set(['undo', 'zero', 'keep']);
/**
 * A522 (owner, 2026-10-17 — Pollo: a clear refused over a shift and two days left open on a till that was off; ending
 * the window later never helps, they have no close): p_close_open (migration 148) — shifts and trading days that began
 * in the window, are still open and saw nothing after it are cleared with the rest instead of refusing. Ticked, the clear
 * runs through purge_test_window / purge_test_menu_window (the old names keep their 8 arguments and call them unticked —
 * no overload), so a cloud before migration 148 keeps working unticked.
 */
const closeOptions = (closeOpen: boolean): Record<string, boolean> => (closeOpen ? { p_close_open: true } : {});
const purgeFn = (menu: boolean, closeOpen: boolean): string =>
  closeOpen ? (menu ? 'purge_test_menu_window' : 'purge_test_window') : (menu ? 'purge_test_menu' : 'purge_test_data');

router.get('/clients/:id/test-data', requireAdmin, async (req: any, res) => {
  const { data: biz } = await supabase.from('businesses').select('id, name, created_at').eq('id', req.params.id).maybeSingle();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }
  const defaults = testWindowDefaults((biz as { created_at?: string }).created_at);
  const from = isTime(req.query.from) ? new Date(req.query.from).toISOString() : defaults.from;
  const to = isTime(req.query.to) ? new Date(req.query.to).toISOString() : defaults.to;
  const stock = STOCK_MODES.has(String(req.query.stock)) ? String(req.query.stock) : 'undo';
  const menu = req.query.menu === 'true';   // A482: the preview counts the whole menu too
  const closeOpen = req.query.close_open === 'true';   // A522: also clear shifts / days still open on tills switched off
  const { data: preview, error } = await supabase.rpc(purgeFn(menu, closeOpen), {
    p_business: biz.id, p_from: from, p_to: to, p_stock_mode: stock, p_delete_customers: req.query.customers === 'true', p_dry_run: true,
    ...closeOptions(closeOpen),
  });
  if (error) {
    // Before migration 122 (132 for the menu) the function does not exist — say so rather than a raw database error.
    const missing = closeOpen && /purge_test_(menu_)?window|p_close_open/.test(error.message) ? 'Run migration 148 first (clear what is still open on points of sale that are off).'
      : /purge_test_menu/.test(error.message) ? 'Run migration 132 first (delete the whole menu).'
      : /purge_test_data/.test(error.message) ? 'Run migration 122 first (clear test data).' : null;
    res.status(503).json({ error: missing ?? error.message, code: 'NOT_READY' });
    return;
  }
  // A till that has not synced since the window ended may still hold test sales it has not sent.
  // A487: the window ends at "now" by default, so a till that synced a minute ago was always "behind" — next to a Fleet
  // page saying "just now". A till that synced within TILL_SYNC_GRACE_MS of now is current: it syncs every minute or so,
  // and whatever it held when the window ended has gone up. Compared as times, not strings (+00:00 vs Z).
  const behindBefore = Math.min(Date.parse(to), Date.now() - TILL_SYNC_GRACE_MS);
  const { data: tills } = await supabase.from('user_devices').select('device_label, terminal_code, last_sync_at, retired_at')
    .eq('business_id', biz.id).is('retired_at', null);
  const behind = ((tills ?? []) as Array<{ device_label: string | null; terminal_code: string | null; last_sync_at: string | null }>)
    .filter((t) => !t.last_sync_at || !(Date.parse(t.last_sync_at) >= behindBefore))
    .map((t) => ({ name: t.terminal_code || t.device_label || 'A POS', last_sync_at: t.last_sync_at }));
  // A488: "N trading day(s) … still open or closed after it" named no day — and the check reads the CLOUD's days, so a
  // close a till made that never reached the cloud looks open here while every till says closed. The same rule as
  // purge_test_data (opened in the window; no closed_at, or closed after the window's end), listed so it can be found.
  const { data: openDays } = await supabase.from('business_days')
    .select('business_date, terminal_code, device_id, status, opened_at, closed_at, branches(name)')
    .eq('business_id', biz.id).gte('opened_at', from).lte('opened_at', to)
    .or(`closed_at.is.null,closed_at.gt.${to}`)
    .order('opened_at', { ascending: true }).limit(20);
  const daysInQuestion = ((openDays ?? []) as Array<any>).map((d) => ({
    business_date: d.business_date, till: d.terminal_code || (d.device_id ? String(d.device_id).slice(0, 8) : null),
    branch: d.branches?.name ?? null, status: d.status, opened_at: d.opened_at, closed_at: d.closed_at,
  }));
  // A482: `menu` (migration 132) — before it the column is missing, so the history is read without it.
  const historyOf = (cols: string) => supabase.from('test_data_purges').select(cols)
    .eq('business_id', biz.id).order('created_at', { ascending: false }).limit(10);
  let { data: history, error: hErr } = await historyOf('from_at, to_at, stock_mode, counts, done_by, created_at, menu');
  if (hErr) ({ data: history } = await historyOf('from_at, to_at, stock_mode, counts, done_by, created_at'));
  res.json({ business: { id: biz.id, name: biz.name }, defaults, window: { from, to }, stock, menu, close_open: closeOpen, preview, tills_behind: behind, days_in_question: daysInQuestion, history: history ?? [] });
});

router.post('/clients/:id/test-data/clear', requireAdmin, requireSuperAdmin, async (req: any, res) => {
  const { data: biz } = await supabase.from('businesses').select('id, name').eq('id', req.params.id).maybeSingle();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }
  const b = req.body ?? {};
  if (!isTime(b.from) || !isTime(b.to)) { res.status(400).json({ error: 'Give when testing started and when it stopped.' }); return; }
  const stock = STOCK_MODES.has(String(b.stock_mode)) ? String(b.stock_mode) : null;
  if (!stock) { res.status(400).json({ error: 'Choose what happens to stock.' }); return; }
  // A482: "Also delete the whole menu" — only an explicit true deletes it; anything else but false/absent is refused.
  if (b.menu !== undefined && typeof b.menu !== 'boolean') { res.status(400).json({ error: 'menu must be true or false.' }); return; }
  const menu = b.menu === true;
  // A522: "Also clear shifts and trading days still open on tills that are switched off" — only an explicit true.
  if (b.close_open !== undefined && typeof b.close_open !== 'boolean') { res.status(400).json({ error: 'close_open must be true or false.' }); return; }
  const closeOpen = b.close_open === true;
  if (String(b.confirm_name ?? '').trim().toLowerCase() !== String(biz.name).trim().toLowerCase()) {
    res.status(400).json({ error: 'Type the client\'s name exactly to confirm.', code: 'CONFIRM_NAME' });
    return;
  }
  const reason = String(b.reason ?? '').trim().slice(0, 300) || 'Test data cleared before go-live';
  const { data: result, error } = await supabase.rpc(purgeFn(menu, closeOpen), {
    p_business: biz.id, p_from: new Date(b.from).toISOString(), p_to: new Date(b.to).toISOString(), p_stock_mode: stock,
    p_delete_customers: b.delete_customers === true, p_dry_run: false, p_done_by: req.adminEmail ?? null, p_reason: reason,
    ...closeOptions(closeOpen),
  });
  if (error) { sendError(res, error); return; }
  const r = result as { ok: boolean; problems: string[]; counts: Record<string, unknown> };
  if (!r.ok) { res.status(409).json({ error: r.problems.join(' '), code: 'NOT_CLEARED', problems: r.problems, counts: r.counts }); return; }
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail, action: 'test_data_cleared', resource: 'business',
    businessId: biz.id, businessName: biz.name, reason,
    after: { from: b.from, to: b.to, stock_mode: stock, delete_customers: b.delete_customers === true, menu, close_open: closeOpen, counts: r.counts },
  });
  res.json(r);
});

/**
 * GET /api/admin/clients/:id/purge-preview — non-destructive dry-run (Stage 2).
 * Counts what a 6-month purge WOULD delete, grouped RETAIN / REVIEW / PURGE.
 * Deletes nothing. This is the artifact for accountant/DPO sign-off.
 */
router.get('/clients/:id/purge-preview', requireAdmin, async (req: any, res) => {
  const { id } = req.params;
  const { data: biz } = await supabase.from('businesses').select('name, status, suspended_at').eq('id', id).single();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }

  const suspendedDays = biz.suspended_at
    ? Math.floor((Date.now() - new Date(biz.suspended_at).getTime()) / 86400000) : null;

  const group = async (tables: string[]) =>
    (await Promise.all(tables.map(async t => ({ table: t, count: await countFor(t, id) }))))
      .filter(r => r.count !== null && (r.count as number) > 0);

  const [purge, review, retain] = await Promise.all([
    group(PURGE_TABLES), group(PURGE_REVIEW_TABLES), group(PURGE_RETAIN_TABLES),
  ]);

  res.json({
    business:       biz.name,
    status:         biz.status,
    suspended_days: suspendedDays,
    grace_days:     180,
    past_grace:     biz.status === 'suspended' && (suspendedDays ?? 0) >= 180,
    purge, review, retain,
    note: 'Preview only — deletes nothing. The destructive purge is not enabled until the RETAIN list, PII handling, and retention period are signed off (docs/SUSPEND-PURGE-PLAN.md).',
  });
});

router.patch('/clients/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { name, type, phone, email, address, tax_pin, vat_rate, currency } = req.body;

  // A495: the client's tax and money settings (VAT rate, currency, type, KRA PIN) change every receipt and report the
  // owner files. A507 (owner, 2026-10-16: "an agent should be able to change but the admin should be notified of the change
  // for verification"): any admin may change them; an agent's change is e-mailed to every super admin (below).
  const taxFields = ['vat_rate', 'currency', 'type', 'tax_pin'].filter((k) => req.body?.[k] !== undefined);
  const inputProblem = adminInputProblems({ vat_rate, currency, type });
  if (inputProblem) { res.status(400).json({ error: inputProblem }); return; }
  if (tax_pin !== undefined && tax_pin !== null && !(typeof tax_pin === 'string' && tax_pin.trim().length <= 20)) {
    res.status(400).json({ error: 'KRA PIN must be text of up to 20 characters.' }); return;
  }

  const { data: before } = await supabase.from('businesses').select('name, status, type, vat_rate, currency, tax_pin').eq('id', id).single();
  if (!before) { res.status(404).json({ error: 'Business not found' }); return; }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (name      !== undefined) updates.name      = name;
  if (type      !== undefined) updates.type      = type;
  if (phone     !== undefined) updates.phone     = phone;
  if (email     !== undefined) updates.email     = email;
  if (address   !== undefined) updates.address   = address;
  if (tax_pin   !== undefined) updates.tax_pin   = tax_pin;
  if (vat_rate  !== undefined) updates.vat_rate  = Number(vat_rate);
  if (currency  !== undefined) updates.currency  = String(currency).trim().toUpperCase();
  // A378: the client's own sign-in address (africanfries.<root>). SwiftPOS sets it here, never the client.
  if (req.body.subdomain !== undefined) {
    const sub = cleanSubdomain(req.body.subdomain);
    if (sub === undefined) {
      const why = typeof req.body.subdomain === 'string' ? subdomainProblem(req.body.subdomain.trim().toLowerCase()) : null;
      res.status(400).json({ error: `Sign-in address: ${why ?? 'not a valid subdomain'}` });
      return;
    }
    updates.subdomain = sub;
  }
  // 0.6.35 (A384): allocate a tech (an active team member) to the client — or null for SwiftPOS support.
  if (req.body.support_admin_id !== undefined) {
    const techId = req.body.support_admin_id || null;
    if (techId) {
      const { data: t } = await supabase.from('admin_users').select('id, is_active').eq('id', techId).maybeSingle();
      if (!t || (t as any).is_active === false) { res.status(400).json({ error: 'That tech is not an active team member' }); return; }
    }
    updates.support_admin_id = techId;
  }

  const { data, error } = await supabase
    .from('businesses').update(updates).eq('id', id).select().single();
  if (error) {
    if ((error as any).code === '23505' && updates.subdomain) {
      res.status(409).json({ error: `Sign-in address "${updates.subdomain}" is already used by another client.` });
      return;
    }
    sendError(res, error); return;
  }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.update', resource: 'business',
    businessId: id, businessName: before?.name,
    before: before ?? undefined, after: updates,
  });
  // A507: an agent's change to the tax and money settings — the super admins verify it.
  const LABEL: Record<string, string> = { vat_rate: 'VAT rate %', currency: 'Currency', type: 'Business type', tax_pin: 'KRA PIN' };
  const changed = taxFields.filter((k) => String((before as any)?.[k] ?? '') !== String(updates[k] ?? ''));
  if (changed.length) {
    notifySuperAdminsToVerify({ who: req.adminEmail, role: req.adminRole, what: 'Changed tax / money settings', client: before?.name,
      changes: changed.map((k) => ({ field: LABEL[k], before: (before as any)?.[k], after: updates[k] })) });
  }

  // A518 (A514 gap): a business that becomes a petrol station gets the built-in Fuel attendant role if it has none of that
  // name (migration 142's rule) — nobody assigned. Nothing is removed on a change away.
  const rolesAdded = updates.type !== undefined && String(before.type ?? '') !== String(updates.type)
    ? await addTypeRoles(id, String(updates.type)) : [];

  res.json({ ...stripSecretColumns(data ?? {}), ...(rolesAdded.length ? { roles_added: rolesAdded } : {}) });   // A507: the edited row carried override_pin_hash back to the browser
});

// A495: suspending (and re-activating) a client stops (or restarts) their whole business — super admin only.
router.post('/clients/:id/suspend', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { reason } = req.body;
  const { data: biz } = await supabase.from('businesses').select('name, status').eq('id', req.params.id).single();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }
  if (biz.status === 'suspended') { res.status(409).json({ error: 'Already suspended' }); return; }

  await supabase.from('businesses')
    .update({ status: 'suspended', suspended_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', req.params.id);

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.suspend', resource: 'business',
    businessId: req.params.id, businessName: biz.name,
    before: { status: biz.status }, after: { status: 'suspended' }, reason,
  });

  res.json({ success: true });
});

router.post('/clients/:id/activate', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { data: biz } = await supabase.from('businesses').select('name, status').eq('id', req.params.id).single();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }

  await supabase.from('businesses')
    .update({ status: 'active', suspended_at: null, updated_at: new Date().toISOString() })
    .eq('id', req.params.id);

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.activate', resource: 'business',
    businessId: req.params.id, businessName: biz.name,
    before: { status: biz.status }, after: { status: 'active' },
  });

  res.json({ success: true });
});

// POST /clients/:id/reset-owner-password
// Resets the restaurant owner's login password. Owners authenticate via Supabase
// Auth, so this sets a new password on their auth user via the admin API (the
// service-role key). The new password is never logged.
// A495: super admin only (one agent could otherwise take over an owner's account), and through setOwnerPassword, which
// signs the owner out of every browser — whoever held the old password is out. The owner must change it at next sign-in.
router.post('/clients/:id/reset-owner-password', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { new_password } = req.body;
  if (!new_password || String(new_password).length < 8) {
    res.status(400).json({ error: 'New password must be at least 8 characters' });
    return;
  }

  const { data: biz } = await supabase
    .from('businesses')
    .select('name, owner_id, email')
    .eq('id', req.params.id)
    .single();
  if (!biz)           { res.status(404).json({ error: 'Not found' }); return; }
  if (!biz.owner_id)  { res.status(400).json({ error: 'This client has no owner login account to reset' }); return; }

  // The admin chose this password, so setOwnerPassword(forceChange) stamps must_change_password on the owner's own
  // row(s) — the ones sign-in reads — so they MUST replace it at next sign-in. One atomic write; the old second
  // resolveOwnerUserId pass could resolve a different row (or none) and silently drop the force. [forced-password-change]
  const setErr = await setOwnerPassword(biz.owner_id, String(new_password), null, { forceChange: true });
  if (setErr) { res.status(500).json({ error: 'Failed to reset owner password' }); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.reset_owner_password', resource: 'business',
    businessId: req.params.id, businessName: biz.name, ip: req.ip,
    // Deliberately does NOT record the new password.
  });

  res.json({ success: true, email: biz.email });
});

// POST /clients/:id/reset-owner-otp — A391: the owner lost the phone with their authenticator app → back to emailed
// codes. Every browser they asked to be remembered must enter a code again.
// A495: super admin only — with a password reset it would hand one agent the whole owner account.
router.post('/clients/:id/reset-owner-otp', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { data: biz } = await supabase.from('businesses').select('name').eq('id', req.params.id).maybeSingle();
  if (!biz) { res.status(404).json({ error: 'Not found' }); return; }
  const ownerId = await resolveOwnerUserId(req.params.id);
  if (!ownerId) { res.status(400).json({ error: 'This client has no owner account to reset' }); return; }
  const err = await useEmailCodes('user', ownerId);
  if (err) { res.status(500).json({ error: 'Could not reset — is migration 119 applied?' }); return; }
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail, action: 'business.reset_owner_otp', resource: 'business',
    businessId: req.params.id, businessName: (biz as any).name, ip: req.ip,
  });
  res.json({ method: 'email' });
});

// POST /clients/:id/change-owner-email — admin changes the owner's LOGIN email (G6).
// Only reset-owner-password existed; a wrong owner email was unfixable. Updates the
// auth email (auto-confirmed so it's usable immediately) and the business contact
// email, audited. Does not reassign ownership — that stays a separate operation.
// A495: super admin only, and the OLD address is told — a takeover by email change cannot happen silently.
router.post('/clients/:id/change-owner-email', requireAdmin, requireSuperAdmin, async (req: any, res) => {
  const newEmail = String(req.body?.new_email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) {
    res.status(400).json({ error: 'A valid email is required' });
    return;
  }

  const { data: biz } = await supabase
    .from('businesses')
    .select('name, owner_id, email')
    .eq('id', req.params.id)
    .single();
  if (!biz)          { res.status(404).json({ error: 'Not found' }); return; }
  if (!biz.owner_id) { res.status(400).json({ error: 'This client has no owner login account' }); return; }
  const oldEmail = String(biz.email ?? '').trim().toLowerCase();   // A495: read before anything changes it

  const { error: authErr } = await supabase.auth.admin.updateUserById(biz.owner_id, {
    email:         newEmail,
    email_confirm: true,
  });
  if (authErr) { sendError(res, authErr, { message: 'Failed to change owner email' }); return; }

  // Keep the business contact email in step with the login email.
  await supabase.from('businesses').update({ email: newEmail }).eq('id', req.params.id);

  // A562: and the owner's own staff row (the one with the old address). Left behind, the owner's next sign-in found no
  // row with the new address and made a SECOND one on the owner's role (auth.ts ensureOwnerUserRow, A451) — the staff
  // list then showed two "Owner" people. Not when another row already has the new address (that one is found instead).
  const ownerRowMoved = await moveOwnerRowEmail(String(req.params.id), oldEmail, newEmail);

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.change_owner_email', resource: 'business',
    businessId: req.params.id, businessName: biz.name,
    before: { email: oldEmail }, after: { email: newEmail }, ip: req.ip,
  });

  let oldNotified = false;
  if (oldEmail && oldEmail !== newEmail && /@/.test(oldEmail)) {
    // Multilingual: in the owner's own language (their back-office choice, else the business's) — lib/accessEmails.ts.
    const lang = await ownerLanguageOf(String(req.params.id)).catch(() => 'en');
    const mail = ownerEmailChangedEmail({ businessName: biz.name, newEmail, lang });
    const sent = await sendEmailChecked({ to: oldEmail, subject: mail.subject, html: mail.html })
      .catch((e: any) => ({ ok: false as const, error: String(e?.message ?? e) }));
    oldNotified = sent.ok === true;
    if (!oldNotified) console.error(`[admin] change-owner-email: could not tell the old address of ${biz.name}:`, (sent as any).error);
  }

  res.json({ success: true, email: newEmail, old_email_notified: oldNotified, owner_row_moved: ownerRowMoved });
});

/** A562: the owner's users row follows a change of the owner's sign-in email (exact, case-insensitive match on the old
 *  address; an ilike pattern alone would let `_` match any character). False when nothing was moved. */
export async function moveOwnerRowEmail(businessId: string, oldEmail: string, newEmail: string): Promise<boolean> {
  if (!oldEmail || oldEmail === newEmail) return false;
  const like = (e: string) => e.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const { data: taken } = await supabase.from('users').select('id, email').eq('business_id', businessId).ilike('email', like(newEmail));
  if (((taken ?? []) as Array<{ email?: string | null }>).some((u) => String(u.email ?? '').trim().toLowerCase() === newEmail)) return false;
  const { data: rows, error } = await supabase.from('users').select('id, email').eq('business_id', businessId).ilike('email', like(oldEmail));
  if (error) { console.error('[admin] A562: could not read the owner\'s row', error.message); return false; }
  const ids = ((rows ?? []) as Array<{ id: string; email?: string | null }>)
    .filter((u) => String(u.email ?? '').trim().toLowerCase() === oldEmail).map((u) => u.id);
  if (ids.length !== 1) return false;   // none, or more than one — never guess whose
  const { error: uErr } = await supabase.from('users').update({ email: newEmail, updated_at: new Date().toISOString() })
    .eq('id', ids[0]).eq('business_id', businessId);
  if (uErr) { console.error('[admin] A562: could not move the owner\'s row to the new email', uErr.message); return false; }
  return true;
}

// ─── FEATURES (feature_flags) ─────────────────────────────────────────────────

router.get('/clients/:id/features', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('feature_flags')
    .select('id, key, enabled, notes, set_by, updated_at')
    .eq('business_id', req.params.id)
    .order('key');
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// A495. A601: the desktop-only cut-off's exemption (cloud_backup) and update release (desktop_updates) are paid too.
const PAID_FEATURES = new Set(['web_hosting', CLOUD_BACKUP_FLAG, DESKTOP_UPDATES_FLAG, THEMES_FREE_FLAG]);   // A617: the free-Themes deal

router.patch('/clients/:id/features/:key', requireAdmin, async (req, res) => {
  const { id, key } = req.params;
  const { enabled, notes } = req.body as { enabled: boolean; notes?: string };
  // A490: the POS options and loyalty are the OWNER's now (Settings › Business, /api/controls); the cashier switches are
  // permissions per role. The portal shows them read-only.
  const refusal = ownerSetsFeature(key);
  if (refusal) { res.status(403).json({ error: refusal, code: 'OWNER_SETS' }); return; }
  // A604: the STANDARD keys are always on (a stored value is ignored) — nothing to store.
  const alwaysOn = alwaysOnFeature(key);
  if (alwaysOn) { res.status(409).json({ error: alwaysOn, code: 'ALWAYS_ON' }); return; }
  if (typeof enabled !== 'boolean') { res.status(400).json({ error: 'enabled must be true or false' }); return; }
  // A495: web access is paid (A584: the cloud plan) — switching it is a super admin's call.
  if (PAID_FEATURES.has(key) && req.adminRole !== 'super_admin') {
    const what = key === CLOUD_BACKUP_FLAG ? 'the cloud backup' : key === DESKTOP_UPDATES_FLAG ? 'desktop updates' : key === THEMES_FREE_FLAG ? 'the free-Themes deal' : 'web access (a paid licence)';
    res.status(403).json({ error: `Only a super admin can switch ${what}.`, code: 'SUPER_ADMIN_REQUIRED' });
    return;
  }

  // A584: the old "Enable web access" (KES 10,000 a year, an invoice raised by the portal) is retired into the cloud plan.
  // Web access is turned ON by recording a payment or a super admin's complimentary paid-until (Plan & billing › Cloud
  // plan). Switching it back on is only allowed for a client whose paid-until is still ahead (it was switched off by
  // mistake) — never a way round the plan, never for a trial (Record payment converts it).
  // A587 (owner, 2026-10-24: "Should Disable switch a client off at once? — yes"): "Disable web access" is a HARD off at
  // once whatever the paid-until (lib/cloudPlan.ts cloudStanding 'off': web paused, sync refused, no POS joins), audited;
  // "Enable" restores it only while the paid-until (a payment's or a complimentary date) is ahead — else 409 and the
  // portal points at Record payment.
  if (key === 'web_hosting' && enabled) {
    const f = (await readCloudFacts([String(id)])).get(String(id));
    const ahead = !!f?.expiresAt && Date.parse(f.expiresAt) > Date.now();
    const onTrial = !!f?.trial && !f.trial.converted_at;
    if (!ahead || onTrial) {
      res.status(409).json({
        error: 'Web access is turned on from the Cloud plan: record the payment (or, for a special case, a complimentary paid-until).',
        code: 'WEB_ACCESS_BY_PLAN',
      });
      return;
    }
  }

  const { data: biz } = await supabase.from('businesses').select('name').eq('id', id).single();

  const { data, error } = await supabase
    .from('feature_flags')
    .upsert({
      business_id: id, key, enabled,
      notes:    notes ?? null,
      set_by:   req.adminEmail,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'business_id,key' })
    .select()
    .single();

  if (error) { sendError(res, error); return; }
  // A581: the lapse gate reads afresh. A601: and the desktop-only cut-off (backup kept, updates released).
  if (PAID_FEATURES.has(key)) forgetStanding(String(id));

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: enabled ? 'feature.enable' : 'feature.disable', resource: 'feature',
    businessId: id, businessName: biz?.name ?? undefined,
    after: { key, enabled },
  });

  // A584: a trial is converted by Record payment only (A569's "Enable web access = a year" is retired with the KES 10,000).
  res.json(data);
});

// ─── LANGUAGES (owner, 2026-12-21: "i will configure them on the admin portal not owners portal") ─────────────
// ZapTill switches Languages on (the 'multilingual' feature above) and sets the client's second language here; the owner
// keeps the rest (Settings › Business › Languages, Settings › Branding). lib/secondLanguage.ts holds the rules.

router.get('/clients/:id/languages', requireAdmin, async (req, res) => {
  try { res.json(await readSecondLanguage(String(req.params.id))); }
  catch (e) { sendError(res, e); }
});

router.put('/clients/:id/second-language', requireAdmin, async (req: any, res) => {
  const id = String(req.params.id);
  const { value, clear_menu_names } = (req.body ?? {}) as { value?: unknown; clear_menu_names?: unknown };
  let before: string | null = null;
  let r;
  try {
    before = (await readSecondLanguage(id)).second;
    r = await setSecondLanguage(id, value ?? '', clear_menu_names === true);
  } catch (e) { sendError(res, e); return; }
  if (!r.ok) { res.status(r.status).json(r.body); return; }
  const { data: biz } = await supabase.from('businesses').select('name').eq('id', id).maybeSingle();
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'languages.second', resource: 'business_settings',
    businessId: id, businessName: biz?.name ?? undefined,
    before: { second_language: before }, after: { second_language: r.value || null, cleared_menu_names: r.cleared },
  });
  res.json({ second: r.value || null, cleared_menu_names: r.cleared });
});

// ─── WEB ACCESS (recurring portal subscription — renewal clock) ───────────────
// Sets businesses.web_access_expires_at, the date the renewal ladder is measured
// against (active → grace → reports_only → locked). Pass null to clear (reverts
// to the legacy feature_flags.web_hosting boolean). This is the writer the renewal
// dashboard uses; enforcement lives in lib/webAccess.ts + the login gate.
// A495: the paid web-access clock — super admin only.
router.patch('/clients/:id/web-access', requireAdmin, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const { expires_at } = req.body as { expires_at: string | null };

  if (expires_at !== null && expires_at !== undefined && isNaN(Date.parse(expires_at))) {
    res.status(400).json({ error: 'expires_at must be an ISO date or null' });
    return;
  }

  const { data: biz } = await supabase.from('businesses').select('name, web_access_expires_at').eq('id', id).single();

  const { data, error } = await supabase
    .from('businesses')
    .update({ web_access_expires_at: expires_at ?? null })
    .eq('id', id)
    .select('id, name, web_access_expires_at')
    .single();

  if (error) { sendError(res, error); return; }

  forgetStanding(id);   // A581: paid-until is web_access_expires_at — the lapse gate reads afresh
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'web_access.set_expiry', resource: 'business',
    businessId: id, businessName: biz?.name ?? undefined,
    before: { web_access_expires_at: biz?.web_access_expires_at ?? null },
    after:  { web_access_expires_at: expires_at ?? null },
  });

  res.json(data);
});

// ─── DESKTOP UPDATES (A348: per-business approval; null = hold) ───────────────
// Owner, 2026-09-28: "hold by default, per business". Tills on 0.6.16+ update only to the version their business is
// approved for (routes/desktopUpdate.ts). The list shows every release the cloud can serve — pre-releases (every build
// from 0.6.16), published ones, and drafts when the token can see them — merged across split copies (A350), and whether each has latest.yml and the
// installer.
router.get('/desktop-releases', requireAdmin, async (req, res) => {
  try {
    // A356: GitHub refusing falls back to the last good list, with a warning. `?meta=1` (the 0.6.18 portal) gets
    // { releases, warning }; without it the answer stays a bare array, so an older portal keeps working.
    const { releases, warning } = await listDesktopReleasesOrStale({ fresh: req.query.fresh === '1' });
    const list = releases.map((r) => ({ version: r.version, draft: r.draft, prerelease: r.prerelease, complete: r.complete, missing: r.missing, copies: r.copies, published_at: r.publishedAt }));
    res.json(req.query.meta === '1' ? { releases: list, warning } : list);
  } catch (e: any) {
    res.status(502).json({ error: `Could not read the releases from GitHub: ${e?.message ?? e}` });
  }
});

// A493 (owner, 2026-10-15): "update approval should live under admin some clients my not want to pay for updates so they
// rather not have the ability to do the update them" — the admin approves or holds a client's till version (A348), never
// the client. A490 had moved it to the owner; that is undone. Validated by lib/desktopVersionApproval.ts.
// A495: stays the admin portal's (A493), and is a super admin's call — the approval is what a client pays for.
router.patch('/clients/:id/desktop-version', requireAdmin, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const checked = await checkApprovableVersion((req.body as { version?: unknown })?.version);
  if (checked.ok === false) { res.status((checked as { status: number }).status).json({ error: (checked as { error: string }).error }); return; }
  const version = checked.version;

  const { data: biz } = await supabase.from('businesses').select('name, desktop_approved_version').eq('id', id).single();
  const { data, error } = await supabase
    .from('businesses')
    .update({ desktop_approved_version: version })
    .eq('id', id)
    .select('id, name, desktop_approved_version')
    .single();
  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: version ? 'desktop_update.approve' : 'desktop_update.hold', resource: 'business',
    businessId: id, businessName: biz?.name ?? undefined,
    before: { desktop_approved_version: (biz as any)?.desktop_approved_version ?? null },
    after:  { desktop_approved_version: version },
  });

  res.json(data);
});

// ─── SUBSCRIPTION ─────────────────────────────────────────────────────────────

router.get('/clients/:id/subscription', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*, plans(id, name, price, billing_cycle, features)')
    .eq('business_id', req.params.id)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// A495: super admin only; the plan and the years are checked BEFORE the current subscription is expired — a bad plan id
// used to expire the client's subscription and then fail, leaving them with none.
router.post('/clients/:id/subscription/renew', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { plan_id, payment_ref, notes } = req.body;
  const { id } = req.params;

  if (!plan_id) { res.status(400).json({ error: 'plan_id is required' }); return; }
  const years = renewYears(req.body?.years ?? 1);
  if (years === null) { res.status(400).json({ error: 'years must be a whole number from 1 to 5' }); return; }

  const { data: biz } = await supabase.from('businesses').select('name').eq('id', id).maybeSingle();
  if (!biz) { res.status(404).json({ error: 'Business not found' }); return; }
  const { data: plan } = await supabase.from('plans').select('name, price').eq('id', plan_id).maybeSingle();
  if (!plan) { res.status(400).json({ error: 'That plan does not exist' }); return; }

  // Expire current subscription
  await supabase.from('subscriptions')
    .update({ status: 'expired', updated_at: new Date().toISOString() })
    .eq('business_id', id)
    .eq('status', 'active');

  const expiresAt = new Date();
  expiresAt.setFullYear(expiresAt.getFullYear() + Number(years));

  const { data, error } = await supabase
    .from('subscriptions')
    .insert({
      business_id: id,
      plan_id,
      status: 'active',
      starts_at: new Date().toISOString(),
      expires_at: expiresAt.toISOString(),
    })
    .select()
    .single();

  if (error) { sendError(res, error); return; }

  // Auto-create invoice if plan has a price
  if (Number(plan.price) > 0) {
    const nextInvNum = await getNextInvoiceNumber();
    await supabase.from('invoices').insert({
      business_id:      id,
      subscription_id:  data.id,
      invoice_number:   nextInvNum,
      amount:           Number(plan.price) * Number(years),
      currency:         'KES',
      status:           payment_ref ? 'paid' : 'pending',
      payment_method:   payment_ref ? 'manual' : null,
      payment_reference: payment_ref ?? null,
      period_start:     new Date().toISOString(),
      period_end:       expiresAt.toISOString(),
      paid_at:          payment_ref ? new Date().toISOString() : null,
    });
  }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'subscription.renew', resource: 'subscription',
    businessId: id, businessName: biz?.name ?? undefined,
    after: { plan: plan.name, years, expires_at: expiresAt.toISOString() },
    reason: notes,
  });

  res.json(data);
});

async function getNextInvoiceNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const { count } = await supabase
    .from('invoices')
    .select('*', { count: 'exact', head: true })
    .like('invoice_number', `INV-${year}-%`);
  const seq = String((count ?? 0) + 1).padStart(4, '0');
  return `INV-${year}-${seq}`;
}

// ─── BILLING (invoices) ───────────────────────────────────────────────────────

router.get('/clients/:id/billing', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('invoices')
    .select('*')
    .eq('business_id', req.params.id)
    .order('created_at', { ascending: false });
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

router.post('/clients/:id/billing', requireAdmin, async (req, res) => {
  const { description, amount, currency = 'KES', due_at, notes } = req.body;
  if (!description || !amount) {
    res.status(400).json({ error: 'description and amount are required' });
    return;
  }

  const invoiceNumber = await getNextInvoiceNumber();
  const { data: biz } = await supabase.from('businesses').select('name').eq('id', req.params.id).single();

  const { data, error } = await supabase
    .from('invoices')
    .insert({
      business_id:    req.params.id,
      invoice_number: invoiceNumber,
      amount:         Number(amount),
      currency,
      status:         'pending',
      period_start:   new Date().toISOString(),
    })
    .select()
    .single();

  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'invoice.create', resource: 'invoice',
    businessId: req.params.id, businessName: biz?.name,
    after: { invoice_number: invoiceNumber, amount, currency },
  });

  res.status(201).json(data);
});

// A495: marking an invoice paid is a money write — super admin only, scoped to the client in the path, the status
// checked against invoices_status_check, and audited (it was not).
router.patch('/clients/:id/billing/:invoiceId', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { id, invoiceId } = req.params;
  const { status, payment_reference, payment_method, paid_at } = req.body;
  if (status !== undefined && !(INVOICE_STATUSES as readonly string[]).includes(status)) {
    res.status(400).json({ error: `status must be one of: ${INVOICE_STATUSES.join(', ')}` }); return;
  }
  if (paid_at !== undefined && paid_at !== null && !isTime(paid_at)) {
    res.status(400).json({ error: 'paid_at must be a date' }); return;
  }
  const { data: before } = await supabase.from('invoices')
    .select('id, invoice_number, status, payment_reference, paid_at').eq('id', invoiceId).eq('business_id', id).maybeSingle();
  if (!before) { res.status(404).json({ error: 'Invoice not found' }); return; }

  const updates: Record<string, unknown> = {};
  if (status             !== undefined) updates.status             = status;
  if (payment_reference  !== undefined) updates.payment_reference  = payment_reference;
  if (payment_method     !== undefined) updates.payment_method     = payment_method;
  if (paid_at            !== undefined) updates.paid_at            = paid_at;
  if (status === 'paid' && !paid_at)    updates.paid_at            = new Date().toISOString();

  const { data, error } = await supabase
    .from('invoices').update(updates).eq('id', invoiceId).eq('business_id', id).select().single();
  if (error) { sendError(res, error); return; }

  const { data: biz } = await supabase.from('businesses').select('name').eq('id', id).maybeSingle();
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: status === 'paid' ? 'invoice.mark_paid' : 'invoice.update', resource: 'invoice',
    businessId: id, businessName: (biz as any)?.name ?? undefined,
    before: before as object, after: updates, ip: req.ip,
  });
  res.json(data);
});

// ─── NOTES ────────────────────────────────────────────────────────────────────

router.get('/clients/:id/notes', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('admin_client_notes')
    .select('*')
    .eq('business_id', req.params.id)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

router.post('/clients/:id/notes', requireAdmin, async (req, res) => {
  const { body, pinned = false } = req.body;
  if (!body?.trim()) { res.status(400).json({ error: 'body is required' }); return; }

  const { data: admin } = await supabase
    .from('admin_users').select('name').eq('id', req.adminId).single();

  const { data, error } = await supabase
    .from('admin_client_notes')
    .insert({
      business_id: req.params.id,
      admin_id:    req.adminId,
      admin_name:  admin?.name ?? req.adminEmail,
      body:        body.trim(),
      pinned,
    })
    .select()
    .single();
  if (error) { sendError(res, error); return; }
  res.status(201).json(data);
});

// ─── AUDIT LOG ────────────────────────────────────────────────────────────────

router.get('/audit', requireAdmin, async (req, res) => {
  const { business_id, action, limit = '50', offset = '0' } = req.query as Record<string, string>;

  let query = supabase
    .from('admin_audit_log')
    .select('*', { count: 'exact' })
    .order('event_time', { ascending: false })
    .limit(parseInt(limit))
    .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1);

  if (business_id) query = query.eq('business_id', business_id);
  if (action)      query = query.ilike('action', `%${action}%`);

  const { data, count, error } = await query;
  if (error) { sendError(res, error); return; }
  res.json({ logs: data ?? [], total: count ?? 0 });
});

// ─── PLANS ────────────────────────────────────────────────────────────────────

router.get('/plans', requireAdmin, async (req, res) => {
  const { data, error } = await supabase.from('plans').select('*').order('price');
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// ─── TECHS (0.6.35, A384) — who may be allocated to a client ──────────────────
// Every active team member, with their number (a tech with no number can be allocated, but the shop's Help then shows
// SwiftPOS support until a number is added). Any admin: the client page's "Support tech" picker reads it.
router.get('/techs', requireAdmin, async (_req, res) => {
  const { data, error } = await supabase
    .from('admin_users').select('id, name, phone').eq('is_active', true).order('name');
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// ─── TEAM (admin users — super_admin only) ────────────────────────────────────

router.get('/team', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('admin_users')
    .select('id, email, name, role, is_active, phone, last_login_at, created_at, otp_method, otp_totp_secret')
    .order('created_at');
  if (error) { sendError(res, error); return; }
  // A391: which sign-in code each uses — never the secret itself.
  res.json((data ?? []).map(({ otp_totp_secret, ...a }: any) => ({ ...a, otp_method: a.otp_method === 'totp' && otp_totp_secret ? 'totp' : 'email' })));
});

// A391: a team member lost the phone with their authenticator app → back to emailed codes (super admin only).
router.post('/team/:id/reset-otp', requireAdmin, requireSuperAdmin, async (req, res) => {
  const err = await useEmailCodes('admin', req.params.id);
  if (err) { res.status(500).json({ error: 'Could not reset — is migration 119 applied?' }); return; }
  await writeAdminAudit({ adminId: req.adminId, adminEmail: req.adminEmail, action: 'team.reset_otp', resource: 'admin_user', after: { id: req.params.id }, ip: req.ip });
  res.json({ method: 'email' });
});

router.post('/team', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { email, name, password, role = 'agent' } = req.body;
  // 0.6.35 (A384): the tech's number, shown on the Help of the clients they look after.
  const phone = cleanPhone(req.body.phone);
  if (phone === undefined) { res.status(400).json({ error: 'Phone: use a Kenyan mobile number, e.g. 0712345678' }); return; }
  if (!email || !name || !password) {
    res.status(400).json({ error: 'email, name, and password are required' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }
  // A495: a role is one of the two the portal knows — anything else was stored and then matched nothing.
  if (!(ADMIN_ROLES as readonly string[]).includes(role)) {
    res.status(400).json({ error: `role must be one of: ${ADMIN_ROLES.join(', ')}` }); return;
  }

  const hash = await bcrypt.hash(password, 12);
  const { data, error } = await supabase
    .from('admin_users')
    .insert({ email: email.toLowerCase().trim(), name, password_hash: hash, role, phone })
    .select('id, email, name, role, is_active, phone, created_at')
    .single();

  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'team.create', resource: 'admin_user',
    after: { email, name, role }, ip: req.ip,
  });

  res.status(201).json(data);
});

router.patch('/team/:id', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { name, role, is_active } = req.body;
  if (req.params.id === req.adminId && is_active === false) {
    res.status(400).json({ error: 'You cannot deactivate your own account' });
    return;
  }
  // A495: validated, and a super admin cannot demote themself (the portal would be left without one by accident).
  if (role !== undefined && !(ADMIN_ROLES as readonly string[]).includes(role)) {
    res.status(400).json({ error: `role must be one of: ${ADMIN_ROLES.join(', ')}` }); return;
  }
  if (is_active !== undefined && typeof is_active !== 'boolean') {
    res.status(400).json({ error: 'is_active must be true or false' }); return;
  }
  if (req.params.id === req.adminId && role !== undefined && role !== 'super_admin') {
    res.status(400).json({ error: 'You cannot remove your own super admin role' }); return;
  }
  const { data: beforeMember } = await supabase.from('admin_users')
    .select('id, email, name, role, is_active, phone').eq('id', req.params.id).maybeSingle();
  if (!beforeMember) { res.status(404).json({ error: 'Team member not found' }); return; }
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (name      !== undefined) updates.name      = name;
  if (role      !== undefined) updates.role      = role;
  if (is_active !== undefined) updates.is_active = is_active;
  if (req.body.phone !== undefined) {                  // 0.6.35 (A384)
    const phone = cleanPhone(req.body.phone);
    if (phone === undefined) { res.status(400).json({ error: 'Phone: use a Kenyan mobile number, e.g. 0712345678' }); return; }
    updates.phone = phone;
  }

  const { data, error } = await supabase
    .from('admin_users').update(updates).eq('id', req.params.id)
    .select('id, email, name, role, is_active, phone').single();
  if (error) { sendError(res, error); return; }
  forgetAdmin(req.params.id);   // A495: a deactivation or demotion bites on this process at once
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'team.update', resource: 'admin_user',
    before: beforeMember as object, after: { id: req.params.id, ...updates }, ip: req.ip,
  });
  res.json(data);
});

export default router;

// ─── BRANCH DESKTOP LICENCES ──────────────────────────────────────────────────
// Each branch requires its own one-off desktop licence fee.
// Multiple devices within a branch are all covered — the unit is the branch.

/**
 * GET /api/admin/clients/:id/branches
 * Returns all branches for a client with their desktop licence status.
 */
router.get('/clients/:id/branches', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('branches')
    .select('id, name, is_main, status, city, desktop_licensed, desktop_licensed_at, desktop_licensed_by, deploy_mode')   // A505: deploy_mode — the mode-switch picker labelled every branch [cloud]
    .eq('business_id', req.params.id)
    .order('is_main', { ascending: false })
    .order('created_at');

  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

/**
 * POST /api/admin/clients/:id/branches — admin creates a branch (G1).
 * Owner self-serve stays blocked (branches are billed separately), so creation is
 * a SwiftPOS-agent operation. The new branch is inert until an admin licenses a
 * till for it — this creates the record + audit only; billing follows via the
 * existing per-branch licence flow.
 */
router.post('/clients/:id/branches', requireAdmin, async (req: any, res) => {
  const businessId = req.params.id;
  const name    = String(req.body?.name ?? '').trim();
  const address = req.body?.address ? String(req.body.address).trim() : null;
  const phone   = req.body?.phone   ? String(req.body.phone).trim()   : null;
  if (!name)             { res.status(400).json({ error: 'Branch name is required' }); return; }
  if (name.length > 100) { res.status(400).json({ error: 'Branch name is too long (max 100)' }); return; }

  const { data: biz } = await supabase.from('businesses').select('id, name').eq('id', businessId).single();
  if (!biz) { res.status(404).json({ error: 'Client not found' }); return; }

  const { data: branch, error } = await supabase
    .from('branches')
    .insert({ business_id: businessId, name, address, phone, is_main: false, status: 'active' })
    .select('id, name, is_main, status, city, desktop_licensed, desktop_licensed_at, desktop_licensed_by')
    .single();
  if (error) { sendError(res, error); return; }

  // A612: a client billed per branch — the new branch gets its own plan (the business's period and amount), due today: its
  // first invoice goes with today's billing pass, then its 7 days. Never a branch quietly unbilled.
  let billedFrom: string | null = null;
  const { data: plans } = await supabase.from('branch_cloud_plans').select('branch_id').eq('business_id', businessId).limit(1);
  if ((plans ?? []).length) {
    const { data: plan } = await supabase.from('cloud_plans').select('period, amount, currency, custom_until').eq('business_id', businessId).maybeSingle();
    if (plan) {
      billedFrom = new Date().toISOString();
      const start = newBranchPremium(await themesFreeFor(businessId));   // A617: the free-Themes deal, when the client is on it
      const bp = await supabase.from('branch_cloud_plans').insert({
        branch_id: (branch as { id: string }).id, business_id: businessId, period: (plan as any).period, amount: (plan as any).amount,
        currency: (plan as any).currency ?? 'KES', custom_until: (plan as any).custom_until ?? null, paid_until: billedFrom,
        created_at: billedFrom, updated_by: req.adminEmail ?? null, notes: 'A612: a new branch — billed from the day it was made',
        premium: start.premium, ...(start.own_prices ? { own_prices: start.own_prices } : {}),
      });
      if (bp.error) { console.error('[admin] new branch plan not written:', bp.error.message); billedFrom = null; }
      else forgetStanding(businessId);
    }
  }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'business.create_branch', resource: 'branch',
    businessId, businessName: biz.name, after: { name, address, phone, cloud_billed_from: billedFrom },
  });

  res.status(201).json({ ...(branch as object), cloud_billed_from: billedFrom });
});

/**
 * PATCH /api/admin/clients/:id/branches/:branchId — admin closes/reopens a branch (G2).
 * Sets status active|inactive. The main branch cannot be closed. An inactive branch
 * is hidden from the branch selector; to stop its tills + billing, revoke the desktop
 * licence separately (kept explicit rather than auto-revoking here so the two
 * operations — and their billing effect — stay visible).
 */
router.patch('/clients/:id/branches/:branchId', requireAdmin, async (req: any, res) => {
  const { id: businessId, branchId } = req.params;
  const status = req.body?.status;
  if (status !== 'active' && status !== 'inactive') {
    res.status(400).json({ error: "status must be 'active' or 'inactive'" }); return;
  }

  const { data: branch } = await supabase
    .from('branches').select('id, name, is_main, status')
    .eq('id', branchId).eq('business_id', businessId).maybeSingle();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }
  if (branch.is_main && status === 'inactive') {
    res.status(400).json({ error: 'The main branch cannot be closed' }); return;
  }

  const { data: updated, error } = await supabase
    .from('branches').update({ status, updated_at: new Date().toISOString() })
    .eq('id', branchId).eq('business_id', businessId)
    .select('id, name, is_main, status, city, desktop_licensed, desktop_licensed_at, desktop_licensed_by').single();
  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: status === 'inactive' ? 'business.close_branch' : 'business.reopen_branch',
    resource: 'branch', businessId, businessName: branch.name,
    before: { status: branch.status }, after: { status },
  });

  res.json(updated);
});

/**
 * POST /api/admin/clients/:id/branches/:branchId/licence
 * Enable or disable desktop licence for a specific branch.
 * Body: { licensed: boolean, invoice_ref?: string, notes?: string }
 *
 * On enable  → sets desktop_licensed = true, auto-creates invoice if price provided.
 * On disable → sets desktop_licensed = false (desktop app blocked on next sync).
 */
// A495: switching a branch's paid desktop licence on or off (and raising its invoice) — super admin only.
router.post('/clients/:id/branches/:branchId/licence', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { id, branchId } = req.params;
  const { licensed, invoice_amount, invoice_ref, notes } = req.body as {
    licensed:        boolean;
    invoice_amount?: number;
    invoice_ref?:    string;
    notes?:          string;
  };
  if (typeof licensed !== 'boolean') { res.status(400).json({ error: 'licensed must be true or false' }); return; }

  // Verify branch belongs to this business
  const { data: branch, error: branchErr } = await supabase
    .from('branches')
    .select('id, name, desktop_licensed, business_id')
    .eq('id', branchId)
    .eq('business_id', id)
    .single();

  if (branchErr || !branch) {
    res.status(404).json({ error: 'Branch not found' });
    return;
  }

  // No-op if already in requested state
  if (branch.desktop_licensed === licensed) {
    res.json({ message: `Branch is already ${licensed ? 'licensed' : 'unlicensed'}`, branch });
    return;
  }

  const updates: Record<string, unknown> = {
    desktop_licensed:    licensed,
    desktop_licensed_at: licensed ? new Date().toISOString() : null,
    desktop_licensed_by: licensed ? req.adminEmail : null,
    updated_at:          new Date().toISOString(),
  };

  const { data: updated, error: updateErr } = await supabase
    .from('branches')
    .update(updates)
    .eq('id', branchId)
    .select()
    .single();

  if (updateErr) { sendError(res, updateErr); return; }

  // Auto-create invoice when licensing a new branch
  if (licensed && invoice_amount && invoice_amount > 0) {
    const year  = new Date().getFullYear();
    const { count } = await supabase
      .from('invoices')
      .select('*', { count: 'exact', head: true })
      .like('invoice_number', `INV-${year}-%`);
    const seq          = String((count ?? 0) + 1).padStart(4, '0');
    const invoiceNumber = `INV-${year}-${seq}`;

    await supabase.from('invoices').insert({
      business_id:       id,
      invoice_number:    invoiceNumber,
      amount:            invoice_amount,
      currency:          'KES',
      status:            invoice_ref ? 'paid' : 'pending',
      payment_reference: invoice_ref ?? null,
      paid_at:           invoice_ref ? new Date().toISOString() : null,
    });
  }

  // Audit trail
  const { data: biz } = await supabase.from('businesses').select('name').eq('id', id).single();
  await writeAdminAudit({
    adminId:      req.adminId,
    adminEmail:   req.adminEmail,
    action:       licensed ? 'branch.licence.enable' : 'branch.licence.disable',
    resource:     'branch',
    businessId:   id,
    businessName: biz?.name,
    before:       { branch_name: branch.name, desktop_licensed: branch.desktop_licensed },
    after:        { branch_name: branch.name, desktop_licensed: licensed },
    reason:       notes,
  });

  // A569 (owner, 2026-10-22: "they should get a 1 month trial plan for cloud if they have subscribed on the desktop
  // platform"): the client's FIRST desktop licence starts a 30-day cloud trial — web access on, no invoice. Once per
  // client, ever; never for a client that had web access (lib/cloudTrial.ts). Never undoes the licence.
  let cloudTrial = null;
  if (licensed) {
    const t = await startTrialIfEligible({ businessId: id, branchId, by: req.adminEmail ?? null });
    if (t.started) {
      cloudTrial = t.trial;
      await writeAdminAudit({
        adminId: req.adminId, adminEmail: req.adminEmail,
        action: 'web_access.trial_start', resource: 'business',
        businessId: id, businessName: biz?.name,
        after: { trial_ends_at: t.trial.ends_at, web_access_expires_at: t.trial.ends_at, branch_name: branch.name, invoice: false },
      });
    }
  }

  res.json(cloudTrial ? { ...updated, cloud_trial: cloudTrial } : updated);
});

/**
 * POST /api/admin/clients/:id/branches/:branchId/enrol-code   (register A69, D4)
 * Admin mints a single-use, BRANCH-BOUND enrolment code for a till. Provisioning
 * lives here, not in the owner dashboard, so a client cannot self-provision — the
 * code is the billable act, gated behind the admin.
 *
 * A415: redeeming it gives the till its OWN session — the till, the business, this
 * branch, no person (lib/deviceGrant.ts). No owner is named on the code; the admin
 * who issued it is in the audit log. The branch must already hold a desktop licence — an enrolled
 * till on an unlicensed branch is refused by the D11 gate at /api/pos/init anyway,
 * so we fail early and clearly here.
 */
router.post('/clients/:id/branches/:branchId/enrol-code', requireAdmin, async (req, res) => {
  const { id: businessId, branchId } = req.params;

  const { data: branch } = await supabase
    .from('branches')
    .select('id, name, desktop_licensed, business_id')
    .eq('id', branchId).eq('business_id', businessId).maybeSingle();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }
  if (!branch.desktop_licensed) {
    res.status(409).json({
      error: 'Assign a desktop licence to this branch before enrolling a POS.',
      code:  'BRANCH_NOT_LICENSED',
    });
    return;
  }
  // A581: a lapsed cloud plan (past its grace) — no new till and no rejoin until the payment is recorded. A612: billed per
  // branch — this branch's own plan.
  if (await enrolRefusal(String(businessId), String(branchId)).catch(() => null)) {
    res.status(409).json({
      error: 'This client\'s cloud plan has lapsed, so a POS cannot be joined. Record the payment on Plan & billing first.',
      code:  'CLOUD_SUBSCRIPTION_ENDED',
    });
    return;
  }

  // Batch: mint `count` single-use codes in one call (default 1, capped). Each is
  // its own single-use, branch-bound code — batching is a convenience, NOT a
  // reusable code. One leaked code still enrols exactly one till.
  const rawCount = Number(req.body?.count);
  const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(20, Math.trunc(rawCount))) : 1;
  const expiresAt = expiryFromNow();

  const raws = Array.from({ length: count }, () => makeCode());
  const rows = raws.map(raw => ({
    business_id: businessId,
    branch_id:   branchId,            // REQUIRED here — admin codes are always branch-bound
    code_hash:   hashCode(raw),
    expires_at:  expiresAt,
  }));
  const { error } = await supabase.from('device_enrolment_codes').insert(rows);
  if (error) { sendError(res, error); return; }

  const { data: biz } = await supabase.from('businesses').select('name').eq('id', businessId).single();
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'branch.enrol_code.issue', resource: 'device_enrolment_code',
    businessId, businessName: biz?.name,
    after: { branch: branch.name, count, expires_at: expiresAt },
  });

  // Raw codes shown ONCE; businessId travels so the admin reads both halves out.
  res.json({ businessId, branchId, branchName: branch.name, expiresAt, codes: raws });
});

/**
 * GET /api/admin/clients/:id/devices   (register A70)
 * The enrolled-device roster for a business: what got provisioned, on which
 * branch, its claimed role, and when it was last seen. Read-only visibility so
 * an admin can see the fleet a client is actually running. `device_role` and
 * `branch_id` are self-reported claims confirmed on the server side (migrations
 * 52/74) — shown as-is here; this is a view, not the gate.
 */
router.get('/clients/:id/devices', requireAdmin, async (req, res) => {
  const { id: businessId } = req.params;

  const { data: devices, error } = await supabase
    .from('user_devices')
    .select('id, device_id, device_label, device_role, status, branch_id, last_seen_at, created_at, app_version, device_secret_hash')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) { sendError(res, error); return; }

  // Resolve branch names in one round-trip rather than N.
  const branchIds = [...new Set((devices ?? []).map(d => d.branch_id).filter(Boolean))];
  let branchName: Record<string, string> = {};
  if (branchIds.length) {
    const { data: branches } = await supabase
      .from('branches').select('id, name').in('id', branchIds);
    branchName = Object.fromEntries((branches ?? []).map(b => [b.id, b.name]));
  }

  // A534: each till's update state (migration 154) and when it last synced — the Desktop updates card's "why isn't this
  // till updating?". A second read so the list above never fails on a database before 154 (that read errors; ignored).
  // ZapTill only: this route is requireAdmin (super admin and agent); no client route selects these columns.
  const updateOf = new Map<string, { update_state: unknown; update_state_at: string | null; last_sync_at: string | null }>();
  {
    const { data: ups, error: upErr } = await supabase
      .from('user_devices')
      .select('id, update_state, update_state_at, last_sync_at')
      .eq('business_id', businessId)
      .limit(500);
    if (!upErr) for (const u of (ups ?? []) as Array<{ id: string; update_state: unknown; update_state_at: string | null; last_sync_at: string | null }>) updateOf.set(u.id, u);
  }

  res.json({
    devices: (devices ?? []).map(d => ({
      updateState:   updateOf.get(d.id)?.update_state ?? null,      // A534
      updateStateAt: updateOf.get(d.id)?.update_state_at ?? null,   // A534
      lastSyncAt:    updateOf.get(d.id)?.last_sync_at ?? null,      // A534: a silent till ("last seen 3 days ago")
      id:         d.id,
      label:      d.device_label ?? '—',
      role:       d.device_role ?? null,          // 'till' | 'node' | 'office' | null
      status:     d.status,                        // pending | approved | rejected
      branchId:   d.branch_id ?? null,
      branch:     d.branch_id ? (branchName[d.branch_id] ?? '—') : '— (unbound)',
      lastSeenAt: d.last_seen_at,
      enrolledAt: d.created_at,
      appVersion: d.app_version ?? null,
      // A477: a till that holds no device secret (it cannot sign itself back in until its next renewal hands one over).
      noDeviceSecret: !!d.device_id && !d.device_secret_hash,
    })),
  });
});

// DELETE /clients/:id/devices/:deviceId — admin revokes a device (G4).
// The stolen/compromised-till kill switch for a SwiftPOS agent: the owner can
// already revoke via the dashboard, but in the field incident (RUNBOOK §0.2) the
// owner may be locked out — the agent needs to act. Mirrors the owner revoke
// (deletes the user_devices row so the device is unknown on its next sync and
// must re-enrol with a fresh code) and records who did it.
router.delete('/clients/:id/devices/:deviceId', requireAdmin, async (req: any, res) => {
  const { id: businessId, deviceId } = req.params;

  const { data: device } = await supabase
    .from('user_devices')
    .select('id, device_label, business_id')
    .eq('id', deviceId)
    .eq('business_id', businessId)
    .maybeSingle();
  if (!device) { res.status(404).json({ error: 'Device not found' }); return; }

  const { error } = await supabase.from('user_devices').delete().eq('id', deviceId);
  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId:    req.adminId,
    adminEmail: req.adminEmail,
    action:     'business.revoke_device',
    resource:   'device',
    businessId,
    reason:     `Revoked device ${device.device_label ?? deviceId}`,
  });
  res.status(204).send();
});

// GET /clients/:id/devices/:deviceId/tech-audit — tech actions logged on a till
// (from the desktop tech console via POST /api/tech/audit). Read-only, scoped.
router.get('/clients/:id/devices/:deviceId/tech-audit', requireAdmin, async (req: any, res) => {
  const { id: businessId, deviceId } = req.params;
  const { data, error } = await supabase
    .from('tech_audit_log')
    .select('id, action, tech_name, detail, occurred_at, branch_id')
    .eq('business_id', businessId)
    .eq('device_id', deviceId)
    .order('occurred_at', { ascending: false })
    .limit(100);
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

// ─── BRANCH TECH REVEAL CODE ──────────────────────────────────────────────────
// The doorknock surfaced on the desktop POS (after long-pressing the logo) for a
// branch. View or regenerate per branch. Delivered to a device at activation.
router.get('/branches/:branchId/reveal-code', requireAdmin, async (req, res) => {
  const branchId = String(req.params.branchId);
  const { data: branch } = await supabase
    .from('branches').select('id, name, business_id, tech_reveal_code').eq('id', branchId).single();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }

  // Assign one lazily if the branch never had a code (pre-migration rows).
  let code = branch.tech_reveal_code;
  if (!code) {
    code = generateRevealCode();
    await supabase.from('branches').update({ tech_reveal_code: code }).eq('id', branchId);
  }
  res.json({ branch_id: branchId, branch_name: branch.name, reveal_code: code });
});

router.post('/branches/:branchId/reveal-code/regenerate', requireAdmin, async (req, res) => {
  const branchId = String(req.params.branchId);
  const { data: branch } = await supabase
    .from('branches').select('id, name, business_id, tech_reveal_code').eq('id', branchId).single();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }

  const code = generateRevealCode();
  const { error } = await supabase.from('branches').update({ tech_reveal_code: code }).eq('id', branchId);
  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'branch.reveal_code.regenerate', resource: 'branch',
    businessId: branch.business_id, businessName: undefined,
    before: { reveal_code: branch.tech_reveal_code ?? null },
    after:  { reveal_code: code },
  });
  res.json({ branch_id: branchId, branch_name: branch.name, reveal_code: code });
});

// ─── TECH ACCESS TOKENS ───────────────────────────────────────────────────────
// Tokens are minted by signTechToken (v2 Ed25519, lib/techToken). The old v1 HMAC
// minter and its hardcoded-default secret were removed (A113) — dead since v2
// landed, and the default was a forgeable-token risk for the destructive paths.

/**
 * POST /api/admin/tech/generate-token
 * Generate a 48h offline tech access token for a specific branch.
 * Auto-approves but creates a notification requiring confirmation.
 */
router.post('/tech/generate-token', requireAdmin, async (req, res) => {
  const { branch_id, business_id } = req.body;
  if (!branch_id || !business_id) {
    res.status(400).json({ error: 'branch_id and business_id are required' });
    return;
  }

  // Verify branch belongs to business
  const { data: branch } = await supabase
    .from('branches').select('id, name, business_id').eq('id', branch_id).eq('business_id', business_id).single();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }

  // Check if this tech has unconfirmed previous access — if so, require manual
  const { data: flag } = await supabase
    .from('tech_approval_flags').select('requires_manual').eq('admin_id', req.adminId).maybeSingle();
  if (flag?.requires_manual) {
    res.status(403).json({
      error: 'Your last access request was never confirmed by an admin. Manual approval required before generating new tokens.',
      code:  'MANUAL_APPROVAL_REQUIRED',
    });
    return;
  }

  const { data: admin } = await supabase.from('admin_users').select('name').eq('id', req.adminId).single();
  const { data: biz }   = await supabase.from('businesses').select('name').eq('id', business_id).single();

  const { token: rawToken } = signTechToken({
    techId: req.adminId, techName: admin?.name ?? req.adminEmail,
    branchId: branch_id, businessId: business_id,
  });
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

  // Store token record
  const { data: tokenRecord, error } = await supabase
    .from('tech_access_tokens')
    .insert({
      admin_id:    req.adminId,
      admin_name:  admin?.name ?? req.adminEmail,
      business_id,
      branch_id,
      branch_name: branch.name,
      token_hash:  tokenHash,
      expires_at:  expiresAt,
      status:      'active',
    })
    .select()
    .single();

  if (error) { sendError(res, error); return; }

  // Create confirmation notification (admin must confirm within 48h)
  await supabase.from('admin_audit_log').insert({
    admin_id:      req.adminId,
    admin_email:   req.adminEmail,
    action:        'tech.access.auto_approved',
    resource:      'tech_token',
    business_id,
    business_name: biz?.name,
    after_data: {
      tech:        admin?.name,
      branch:      branch.name,
      token_id:    tokenRecord.id,
      expires_at:  expiresAt,
      note:        'Auto-approved. Confirm this access was authorized within 48h.',
    },
  });

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'tech.token.generate', resource: 'tech_token',
    businessId: business_id, businessName: biz?.name,
    after: { branch: branch.name, expires_at: expiresAt },
  });

  res.json({
    token:      rawToken,    // shown once — tech copies this to their phone
    token_id:   tokenRecord.id,
    expires_at: expiresAt,
    branch:     branch.name,
    business:   biz?.name,
  });
});

/**
 * GET /api/admin/tech/tokens
 * List recent tech access tokens — for the admin confirmation queue.
 */
router.get('/tech/tokens', requireAdmin, async (req, res) => {
  const { status, limit = '50' } = req.query as Record<string, string>;

  let query = supabase
    .from('tech_access_tokens')
    .select('id, admin_id, admin_name, branch_name, status, expires_at, used_at, confirmed_at, revoked_at, created_at, businesses(name)')
    .order('created_at', { ascending: false })
    .limit(parseInt(limit));

  if (status) query = query.eq('status', status);

  // Non-super-admin sees only their own tokens
  if (req.adminRole !== 'super_admin') query = query.eq('admin_id', req.adminId);

  const { data, error } = await query;
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

/**
 * POST /api/admin/tech/tokens/:id/confirm
 * Confirm that tech access was authorized. Clears any manual-approval flag.
 */
// A495: a confirmation is a second person's check — the admin who generated the token cannot confirm it, and every
// confirmation is audited. Super admin only (an agent sees only their own tokens anyway).
router.post('/tech/tokens/:id/confirm', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { data: token } = await supabase
    .from('tech_access_tokens').select('*').eq('id', req.params.id).maybeSingle();
  if (!token) { res.status(404).json({ error: 'Token not found' }); return; }
  if (token.admin_id === req.adminId) {
    res.status(403).json({ error: 'Another admin must confirm access you generated yourself.', code: 'SELF_CONFIRM' });
    return;
  }

  await supabase.from('tech_access_tokens')
    .update({ confirmed_at: new Date().toISOString() })
    .eq('id', req.params.id);

  // Clear the manual-approval flag for this tech
  await supabase.from('tech_approval_flags')
    .upsert({ admin_id: token.admin_id, requires_manual: false, last_unconfirmed_at: null, updated_at: new Date().toISOString() }, { onConflict: 'admin_id' });

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'tech.token.confirm', resource: 'tech_token',
    businessId: token.business_id, businessName: token.branch_name,
    after: { token_id: token.id, tech: token.admin_name }, ip: req.ip,
  });
  res.json({ success: true });
});

/**
 * POST /api/admin/tech/tokens/:id/revoke
 * Revoke an active token. The offline revocation cache refreshes every 5 min.
 */
router.post('/tech/tokens/:id/revoke', requireAdmin, async (req, res) => {
  const { reason } = req.body;
  const { data: token } = await supabase
    .from('tech_access_tokens').select('*').eq('id', req.params.id).single();
  if (!token) { res.status(404).json({ error: 'Token not found' }); return; }

  await supabase.from('tech_access_tokens').update({
    status:     'revoked',
    revoked_at: new Date().toISOString(),
    revoked_by: req.adminEmail,
  }).eq('id', req.params.id);

  // Set manual-approval flag on this tech
  await supabase.from('tech_approval_flags')
    .upsert({ admin_id: token.admin_id, requires_manual: true, last_unconfirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'admin_id' });

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'tech.token.revoke', resource: 'tech_token',
    businessId: token.business_id, businessName: token.branch_name,
    reason,
  });

  res.json({ success: true });
});

// ─── MODE SWITCH MANAGEMENT ───────────────────────────────────────────────────

function generateSwitchToken(branchId: string, fromMode: string, toMode: string): string {
  // 12-character alphanumeric code — easy to type on site
  const rand = crypto.randomBytes(9).toString('base64url').slice(0, 12).toUpperCase();
  return rand;
}

/**
 * POST /api/admin/mode-switch/generate
 * Admin generates a one-time mode switch token for a branch.
 * Token is valid for 7 days — gives the tech time to schedule the site visit.
 */
// A495: moving a branch between local and cloud moves its whole order history — super admin only, to a known mode.
router.post('/mode-switch/generate', requireAdmin, requireSuperAdmin, async (req, res) => {
  const { business_id, branch_id, to_mode, notes } = req.body;
  if (!business_id || !branch_id || !to_mode) {
    res.status(400).json({ error: 'business_id, branch_id, and to_mode are required' });
    return;
  }
  if (!(MODE_SWITCH_TARGETS as readonly string[]).includes(to_mode)) {
    res.status(400).json({ error: `to_mode must be one of: ${MODE_SWITCH_TARGETS.join(', ')}` });
    return;
  }

  const { data: branch } = await supabase
    .from('branches').select('id, name, deploy_mode').eq('id', branch_id).eq('business_id', business_id).single();
  if (!branch) { res.status(404).json({ error: 'Branch not found' }); return; }

  if (branch.deploy_mode === to_mode) {
    res.status(409).json({ error: `Branch is already in ${to_mode} mode` }); return;
  }

  // Cancel any pending switch for this branch
  await supabase.from('mode_switch_requests')
    .update({ status: 'cancelled' })
    .eq('branch_id', branch_id)
    .eq('status', 'pending');

  const rawToken  = generateSwitchToken(branch_id, branch.deploy_mode, to_mode);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  const { data: biz } = await supabase.from('businesses').select('name').eq('id', business_id).single();

  const { data: switchReq, error } = await supabase
    .from('mode_switch_requests')
    .insert({
      business_id, branch_id,
      from_mode:   branch.deploy_mode,
      to_mode,
      token_hash:  tokenHash,
      generated_by: req.adminEmail,
      approved_by:  req.adminEmail,
      status:      'pending',
      expires_at:  expiresAt,
      notes,
    })
    .select()
    .single();

  if (error) { sendError(res, error); return; }

  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'mode_switch.generate', resource: 'branch',
    businessId: business_id, businessName: biz?.name,
    after: { branch: branch.name, from: branch.deploy_mode, to: to_mode },
    reason: notes,
  });

  res.json({
    switch_token: rawToken,   // shown once — share with tech securely
    request_id:   switchReq.id,
    from_mode:    branch.deploy_mode,
    to_mode,
    branch:       branch.name,
    expires_at:   expiresAt,
    instruction:  `Tech enters this code on site: ${rawToken}`,
  });
});

/**
 * GET /api/admin/mode-switch/requests
 * List mode switch requests with their status.
 */
router.get('/mode-switch/requests', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('mode_switch_requests')
    .select('*, businesses(name), branches(name)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) { sendError(res, error); return; }
  res.json(data ?? []);
});

/**
 * POST /api/admin/mode-switch/:id/cancel
 * Cancel a pending switch request.
 */
router.post('/mode-switch/:id/cancel', requireAdmin, async (req, res) => {
  const { data: pending } = await supabase.from('mode_switch_requests')
    .select('id, business_id, branch_id, from_mode, to_mode, status').eq('id', req.params.id).maybeSingle();
  if (!pending) { res.status(404).json({ error: 'Switch request not found' }); return; }
  if (pending.status !== 'pending') { res.status(409).json({ error: `This switch is already ${pending.status}` }); return; }
  await supabase.from('mode_switch_requests')
    .update({ status: 'cancelled' })
    .eq('id', req.params.id)
    .eq('status', 'pending');
  // A495: audited — who called off a switch, and which.
  await writeAdminAudit({
    adminId: req.adminId, adminEmail: req.adminEmail,
    action: 'mode_switch.cancel', resource: 'branch', businessId: pending.business_id,
    before: { status: 'pending' }, after: { request_id: pending.id, from: pending.from_mode, to: pending.to_mode, status: 'cancelled' }, ip: req.ip,
  });
  // A507: an agent may call off a switch (a super admin started it); the super admins are told, to verify.
  const { data: bizRow } = await supabase.from('businesses').select('name').eq('id', pending.business_id).maybeSingle();
  notifySuperAdminsToVerify({ who: req.adminEmail, role: req.adminRole, what: 'Cancelled a mode switch', client: (bizRow as any)?.name ?? null,
    changes: [{ field: 'Mode switch', before: `${pending.from_mode} → ${pending.to_mode} (pending)`, after: 'cancelled' }] });
  res.json({ success: true });
});

// ── Watchdog (A383) ──────────────────────────────────────────────────────────
// What the cloud's watchdog has found and not yet seen clear, and which channels are set (Telegram / email). The test
// sends one message through both, so the admin knows an alert would reach them before a real one is needed.
// A392: the Alerts page — open problems (or the last 14 days' resolved ones: ?status=resolved), the counters since the
// last digest, and what the cloud saw recently that is not (yet) an alert: refused sign-ins and refused till syncs.
router.get('/watchdog', requireAdmin, async (req, res) => {
  const resolved = req.query.status === 'resolved';
  const cols = 'id, alert_key, severity, business_id, title, detail, first_seen_at, last_seen_at, last_notified_at, notify_count, resolved_at';
  const query = (c: string) => {
    let q = supabase.from('watchdog_alerts').select(c);
    q = resolved
      ? q.not('resolved_at', 'is', null).gte('resolved_at', new Date(Date.now() - 14 * 86_400_000).toISOString()).order('resolved_at', { ascending: false })
      : q.is('resolved_at', null).order('first_seen_at', { ascending: false });
    return q.limit(200);
  };
  let { data, error } = await query(`${cols}, acknowledged_at, acknowledged_by`);
  if (error && /acknowledged_/.test(error.message ?? '')) ({ data, error } = await query(cols) as any);   // before migration 119
  if (error) { res.status(500).json({ error: 'Could not read the watchdog alerts' }); return; }

  const now = Date.now();
  const signins = recentSignInFailures().filter((f) => f.at >= now - 30 * 60_000).slice(-50).reverse()
    .map((f) => ({ at: new Date(f.at).toISOString(), account: f.account, ip: f.ip, where: f.where }));
  const sync = recentSyncAttempts().map((list) => {
    const fails = list.filter((a) => !a.ok || (a.rejected ?? 0) > 0);
    if (!fails.length) return null;
    const last = fails[fails.length - 1];
    return { device_id: last.deviceId, business_id: last.businessId, refused: fails.length, last_at: new Date(last.at).toISOString(),
             status: last.status, code: last.code ?? null, error: last.error ?? null, hint: syncRefusalHint(last.status, last.code) };
  }).filter(Boolean);

  res.json({ channels: alertChannels(), alerts: data ?? [], counters: digestCounters(false), recent: { signins, sync } });
});

// A392: mute (or unmute) an alert's reminders — it stays listed until it clears.
router.post('/watchdog/:id/ack', requireAdmin, async (req: any, res) => {
  const mute = req.body?.mute !== false;
  const { error } = await supabase.from('watchdog_alerts')
    .update(mute ? { acknowledged_at: new Date().toISOString(), acknowledged_by: req.adminEmail ?? null }
                 : { acknowledged_at: null, acknowledged_by: null })
    .eq('id', req.params.id);
  if (error) { res.status(500).json({ error: 'Could not save — is migration 119 applied?' }); return; }
  res.json({ muted: mute });
});

// ── A589: the admin's alert settings and the bell ─────────────────────────────
// Owner, 2026-10-25: "till not closed should not come as an email for each client; let it be a notification on the admin
// portal … or if they must come as an email let it be a table". Every admin reads; a super admin changes what is emailed
// at once, the digest time and the two daily emails (lib/adminAlertPolicy.ts — public.admin_settings, migration 174).
router.get('/alert-settings', requireAdmin, async (_req, res) => {
  res.json({ settings: await readAlertSettings(), defaults: DEFAULT_ALERT_SETTINGS, categories: ALERT_CATEGORIES, channels: alertChannels() });
});

router.put('/alert-settings', requireAdmin, requireSuperAdmin, async (req: any, res) => {
  const body = req.body ?? {};
  if (body.digestTime !== undefined && (typeof body.digestTime !== 'string' || !DIGEST_TIME_RE.test(body.digestTime))) {
    res.status(400).json({ error: 'The digest time must be HH:MM (24 hours, Nairobi), e.g. 07:00.' }); return;
  }
  if (body.instant !== undefined && !Array.isArray(body.instant)) { res.status(400).json({ error: 'instant must be a list of categories' }); return; }
  const known = new Set(ALERT_CATEGORIES.map((c) => c.id as string));
  const unknown = (Array.isArray(body.instant) ? body.instant : []).filter((c: unknown) => typeof c !== 'string' || !known.has(c));
  if (unknown.length) { res.status(400).json({ error: `Unknown categories: ${unknown.join(', ')}` }); return; }
  const before = await readAlertSettings();
  const next = normalizeAlertSettings({ ...before, ...body });
  const saved = await saveAlertSettings(next, req.adminEmail ?? null);
  if (!saved.ok) { res.status(503).json({ error: 'Could not save — is migration 174 applied?' }); return; }
  await writeAdminAudit({ adminId: req.adminId, adminEmail: req.adminEmail, action: 'alert_settings.update', resource: 'admin_settings',
    before, after: next, ip: req.ip });
  res.json({ settings: next });
});

// The bell: the newest notifications (?unread=1: the unread only) and how many are unread.
router.get('/notifications', requireAdmin, async (req, res) => {
  const unreadOnly = req.query.unread === '1' || req.query.unread === 'true';
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  let q = supabase.from('admin_notifications').select('id, category, business_id, alert_key, title, detail, data, created_at, read_at, read_by');
  if (unreadOnly) q = q.is('read_at', null);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(limit);
  if (error) { res.json({ notifications: [], unread: 0, unavailable: true }); return; }   // before migration 174: an empty bell
  const counted = await supabase.from('admin_notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  res.json({ notifications: data ?? [], unread: Number(counted.count ?? 0) });
});

// Mark read: { ids: [...] } or { all: true }.
router.post('/notifications/read', requireAdmin, async (req: any, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string').slice(0, 500) : [];
  if (!ids.length && req.body?.all !== true) { res.status(400).json({ error: 'Give ids, or all: true' }); return; }
  let q = supabase.from('admin_notifications').update({ read_at: new Date().toISOString(), read_by: req.adminEmail ?? null }).is('read_at', null);
  if (ids.length) q = q.in('id', ids);
  const { error } = await q;
  if (error) { res.status(503).json({ error: 'Could not save — is migration 174 applied?' }); return; }
  res.json({ ok: true });
});

// A495: requireAdmin first — requireSuperAdmin alone read a role nothing had verified (no token, no role, refused only by luck).
router.post('/watchdog/test', requireAdmin, requireSuperAdmin, async (req: any, res) => {
  const who = req.adminEmail ?? 'an admin';
  // A592: laid out like every alert — so the test shows what a real one looks like (HTML, the buttons, the email).
  const links = alertLinks();
  const sent = await notifyRendered(renderMessage({
    tone: 'test', headline: 'Test alert', subject: '🧪 ZapTill test alert',
    summary: 'If you can read this, the watchdog can reach you.',
    facts: [['Sent by', String(who)], ['When', eatStamp(new Date())]],
    buttons: [{ text: 'Open alerts', url: alertsUrl(links) }],
  }, links));
  res.json({ channels: alertChannels(), sent });
});
