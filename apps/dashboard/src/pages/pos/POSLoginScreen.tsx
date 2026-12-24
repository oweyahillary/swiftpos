/**
 * POSLoginScreen — Unified POS entry point
 *
 * One URL for everyone: owner, manager, cashier.
 * After login the server returns role + permissions.
 * resolveRoute() decides where to send them — one consistent decision tree.
 */

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePOSAuth } from '../../context/POSAuthContext';
import { useBusiness } from '../../context/BusinessContext';
import { resolveRoute } from '../../lib/posRouting';

import { API_URL } from '../../lib/config';
import { getDeviceHint } from '../../lib/deviceFingerprint';
import { useTenant, tenantSignInFields } from '../../lib/tenant';
import { TenantBrand, UnknownTenantAddress } from '../../components/TenantBrand';
import { usePosNameLines } from '../../context/LanguageProviders';   // owner 2026-12-21: the names in the owner's order
import { readOtpTrust, saveOtpTrust, dropOtpTrust } from '../../lib/otpTrust';   // A391
import OtpCodeStep, { type OtpPrompt } from '../../components/OtpCodeStep';
import { useWords } from '@zaptill/ui/i18n';
import { sayError } from '@zaptill/ui/serverErrors';   // phase 5: the cloud's refusal in the screen's language
import { SIGNIN_WORDS } from '@zaptill/core/words/signin';
const BASE_URL = API_URL;
/** A608: said when the cloud gives no words of its own. */
const PIN_MIN = 4;
const PIN_MAX = 6;

interface Branch { id: string; name: string; licensed: boolean; }
type Step = 'login' | 'branch';

export default function POSLoginScreen() {
  const w = useWords(SIGNIN_WORDS);
  const navigate = useNavigate();
  const { setCashierSession, session } = usePOSAuth();
  const { business } = useBusiness();
  const tenant = useTenant();   // A378: on a client's own address — their logo, and sign-in locked to them
  // Owner, 2026-12-21: the business's names in the owner's order, in the name pill (no logo beside it). On the client's
  // own address TenantBrand shows the cloud's order under their logo (tenant.names — right even on a new device).
  const nameLines = usePosNameLines(business?.name ?? '', false);

  const [step, setStep]               = useState<Step>('login');
  const [email, setEmail]             = useState('');
  const [pin, setPin]                 = useState('');
  const [error, setError]             = useState('');
  const [loading, setLoading]         = useState(false);
  const [shake, setShake]             = useState(false);
  const [successName, setSuccessName] = useState('');
  const [branches, setBranches]       = useState<Branch[]>([]);
  const [pendingData, setPendingData]       = useState<any>(null);
  const [deviceRejected, setDeviceRejected] = useState(false);
  const [devicePending,  setDevicePending]  = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  // A391: owners and managers enter a one-time code after the PIN (cashiers do not).
  const [otp, setOtp]           = useState<OtpPrompt | null>(null);
  const [otpCode, setOtpCode]   = useState('');
  const [remember, setRemember] = useState(true);
  const [otpPass, setOtpPass]   = useState('');   // lets the branch choice that follows sign in without a second code
  // A608 (owner, 2026-10-29: "they don't key in a PIN on the web POS; PIN on the web strictly remains for cashiers"): a
  // manager's PIN is refused here (the cloud's USE_WEB_DASHBOARD) — they are told to sign in to the web dashboard.
  const [useDashboard, setUseDashboard] = useState('');

  // If the terminal was kicked back here by a token expiry, tell the cashier why
  // (set by POSAuthContext on the 'swiftpos:session-expired' signal).
  useEffect(() => {
    if (sessionStorage.getItem('swiftpos_pos_expired')) {
      sessionStorage.removeItem('swiftpos_pos_expired');
      setError(w('sessionExpired'));
    }
  }, []);

  // ── If already logged in, route immediately based on role ─────────────────
  useEffect(() => {
    if (!session) return;
    if (session.fromDashboard) { navigate('/pos/cashier', { replace: true }); return; }   // A608: opened from the dashboard
    const dest = resolveRoute(session.permissions, session.role);
    if (dest === '/') {
      // Owner needs Supabase — clear POS session and go to dashboard login
      // Don't clearCashierSession here; they may want POS later
      navigate('/', { replace: true });
    } else {
      // A608: the web manager portal is retired — an old manager PIN session goes to the dashboard (its sign-in when signed out).
      navigate(dest === '/manager' ? '/dashboard' : dest, { replace: true });
    }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  // No auto-submit. Submitting the instant length hit PIN_MIN (4) fired a login
  // with a truncated PIN for every 5–6 digit user, and triggerError cleared the
  // field, so longer PINs could never be completed — a hard lockout for managers
  // on 6-digit PINs. The user completes their PIN (4–6) and presses Confirm,
  // matching PinPage and the lock screen.

  // ── Core login ────────────────────────────────────────────────────────────
  async function handleLogin(emailVal: string, pinVal: string,
    otpExtra?: { otp_code?: string; otp_remember?: boolean; otp_resend?: boolean; otp_use_email?: boolean }) {
    if (!emailVal.trim() || !pinVal) return;
    setLoading(true); setError('');
    const trust = readOtpTrust(emailVal);

    try {
      const res = await fetch(`${BASE_URL}/api/auth/pos-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email:       emailVal.trim().toLowerCase(),
          pin:         pinVal,
          surface:     'web',
          device_hint: await getDeviceHint(),
          ...tenantSignInFields(),
          ...(trust ? { otp_trust: trust } : {}),
          ...(otpExtra ?? {}),
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        // A391: the PIN was right — now the code. The PIN is kept for the next try.
        if (data.code === 'OTP_REQUIRED') {
          dropOtpTrust(emailVal);
          setOtp({ method: data.method, sentTo: data.sent_to, note: otpExtra?.otp_resend ? w('newCodeSent') : '' });
          setOtpCode('');
          return;
        }
        if (otp && ['OTP_INVALID', 'OTP_EXPIRED', 'OTP_EMAIL_FAILED'].includes(data.code)) {
          setError(data.error ? sayError(data.error, data.code) : w('codeWrong')); setOtpCode('');
          return;
        }
        // Server signals device gating via `code` (not `device_status`).
        if (data.code === 'DEVICE_REJECTED')       { setDeviceRejected(true); return; }
        if (data.code === 'DEVICE_NOT_REGISTERED')  { setDevicePending(true);  return; }
        if (data.code === 'USE_WEB_DASHBOARD')      { setPin(''); setUseDashboard(data.error ? sayError(data.error, data.code) : w('dashboardNote')); return; }   // A608
        triggerError(data.error ? sayError(data.error, data.code) : w('loginFailed'));
        return;
      }

      saveOtpTrust(emailVal, data.otp_trust);
      setOtpPass(data.otp_trust ?? data.otp_pass ?? '');
      setOtp(null);

      // Store tokens for api.ts (business data fetch etc.). A494: a person with several branches gets the branch list
      // first and no tokens — nothing is stored until a branch is picked (it stored the string "undefined").
      if (data.accessToken ?? data.token) localStorage.setItem('swiftpos_pos_token', data.accessToken ?? data.token);
      if (data.refreshToken) localStorage.setItem('swiftpos_pos_refresh_token', data.refreshToken);

      setSuccessName(data.staff.name);

      if (data.needsBranchSelection) {
        // Multiple branches — show picker
        setPendingData(data);
        setBranches(data.branches ?? []);
        setTimeout(() => setStep('branch'), 500);
      } else {
        // Single branch auto-resolved — open immediately
        const branchId   = data.branchId;
        const branchName = data.branches?.find((b: Branch) => b.id === branchId)?.name
          ?? data.branches?.[0]?.name ?? '';
        setTimeout(() => finishLogin(data, branchId, branchName), 600);
      }
    } catch {
      triggerError(w('networkError'));
    } finally {
      setLoading(false);
    }
  }

  // ── After branch is known — set session and navigate ─────────────────────
  function finishLogin(data: any, branchId: string, branchName: string) {
    const dest = resolveRoute(data.permissions, data.staff.role);

    // Owner goes to full dashboard — no POS session needed
    if (dest === '/') {
      navigate('/');
      return;
    }
    // A608: never the web manager portal from a PIN — managers sign in to the web dashboard (the cloud refuses their PIN
    // here; this is for a cloud that does not yet).
    if (dest === '/manager') {
      localStorage.removeItem('swiftpos_pos_token'); localStorage.removeItem('swiftpos_pos_refresh_token');
      setStep('login'); setSuccessName(''); setPin(''); setUseDashboard(w('dashboardNote'));
      return;
    }

    // Manager or cashier — set POS session then navigate
    setCashierSession({
      token:        data.accessToken ?? data.token,
      refreshToken: data.refreshToken ?? '',
      staffId:      data.staff.id,
      staffName:    data.staff.name,
      role:         data.staff.role,
      branchId:     branchId ?? '',
      branchName:   branchName ?? '',
      businessType: (business?.type as any) ?? 'retail',
      currency:     business?.currency ?? 'KES',
      permissions:  data.permissions,
    });

    navigate(dest, { replace: true });
  }

  // ── Branch selection (multi-branch users) ─────────────────────────────────
  async function selectBranch(branch: Branch) {
    if (!branch.licensed) {
      setError(w('branchNoLicence', { name: branch.name }));
      return;
    }
    setLoading(true); setError('');
    try {
      const res = await fetch(`${BASE_URL}/api/auth/pos-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email:     email.trim().toLowerCase(),
          pin,
          branch_id: branch.id,
          surface:   'web',
          // A506: the same device as the first call — without it the cloud fingerprints another device, so with device
          // registration on a cashier of several branches was told "This device is not yet approved" at the picker.
          device_hint: await getDeviceHint(),
          ...tenantSignInFields(),
          ...(otpPass || readOtpTrust(email) ? { otp_trust: otpPass || readOtpTrust(email) } : {}),   // A391
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        // A506: as the first step does (the picker renders before these screens, so leave it).
        if (data.code === 'DEVICE_REJECTED')      { setStep('login'); setDeviceRejected(true); return; }
        if (data.code === 'DEVICE_NOT_REGISTERED') { setStep('login'); setDevicePending(true);  return; }
        setError(data.error ? sayError(data.error, data.code) : w('failed')); return;
      }
      localStorage.setItem('swiftpos_pos_token', data.accessToken ?? data.token);
      if (data.refreshToken) localStorage.setItem('swiftpos_pos_refresh_token', data.refreshToken);
      finishLogin(data, branch.id, branch.name);
    } catch {
      setError(w('networkError'));
    } finally {
      setLoading(false);
    }
  }

  function triggerError(msg: string) {
    setError(msg); setShake(true); setPin('');
    setTimeout(() => setShake(false), 500);
  }

  function pressDigit(d: string) {
    if (loading || pin.length >= PIN_MAX || !email.trim()) return;
    setError(''); setPin(p => p + d);
  }

  function pressBackspace() {
    if (loading) return;
    setError(''); setPin(p => p.slice(0, -1));
  }

  function pressConfirm() {
    if (loading || pin.length < PIN_MIN || !email.trim()) return;
    handleLogin(email, pin);
  }

  const keys = ['1','2','3','4','5','6','7','8','9','','0','⌫'];
  const pinReady = email.trim().length > 0;

  // ── Branch picker ──────────────────────────────────────────────────────────
  if (step === 'branch') {
    return (
      <div style={st.root}>
        <div style={st.header}>
          <div style={st.logo}><span>⚡</span><span style={st.logoText}>ZapTill</span></div>
        </div>
        <div style={st.main}>
          <div style={{ ...st.card, maxWidth: 420 }}>
            <div style={{ fontSize: 32, marginBottom: 6 }}>👋</div>
            <h2 style={st.title}>{w('welcome', { name: successName })}</h2>
            <p style={st.subtitle}>{w('whichBranch')}</p>
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
              {branches.map(b => (
                <button key={b.id} onClick={() => selectBranch(b)} disabled={loading}
                  style={{
                    width: '100%', padding: '14px 18px',
                    background: b.licensed ? '#1e3a5f' : '#1e293b',
                    border: `1px solid ${b.licensed ? 'rgb(var(--act-fill, 59 130 246) / 0.4)' : '#334155'}`,
                    borderRadius: 12, cursor: b.licensed ? 'pointer' : 'not-allowed',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    opacity: loading ? 0.6 : 1,
                  }}>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: b.licensed ? '#f1f5f9' : '#64748b' }}>{b.name}</div>
                    {!b.licensed && <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>{w('noDesktopLicenceShort')}</div>}
                  </div>
                  {b.licensed && <span style={{ color: 'rgb(var(--act-text, 96 165 250))' }}>→</span>}
                </button>
              ))}
            </div>
            {error && <p style={{ ...st.errorText, opacity: 1, marginTop: 14 }}>{error}</p>}
            <button style={{ marginTop: 20, background: 'transparent', border: 'none', color: '#475569', fontSize: 13, cursor: 'pointer' }}
              onClick={() => { setStep('login'); setSuccessName(''); setPin(''); setError(''); }}>
              {w('backToLogin')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Login form ─────────────────────────────────────────────────────────────

  // A378: an address no business has — say so instead of a keypad that could not sign anyone in.
  if (tenant.status === 'unknown') return <UnknownTenantAddress subdomain={tenant.subdomain} />;

  // ── Device pending / rejected screens ─────────────────────────────────────
  if (deviceRejected) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="bg-gray-900 border border-red-500/40 rounded-2xl p-8 max-w-sm w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/15 text-red-400 text-2xl flex items-center justify-center mx-auto">✕</div>
          <h2 className="text-white font-bold text-lg">{w('deviceBlocked')}</h2>
          <p className="text-gray-400 text-sm">{w('deviceBlockedNote')}</p>
        </div>
      </div>
    );
  }

  if (devicePending) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="bg-gray-900 border border-amber-500/40 rounded-2xl p-8 max-w-sm w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-400 text-2xl flex items-center justify-center mx-auto animate-pulse">⏳</div>
          <h2 className="text-white font-bold text-lg">{w('waitingApproval')}</h2>
          <p className="text-gray-400 text-sm">
            {w('approvalNote')}
          </p>
          <button
            onClick={() => { setDevicePending(false); setError(''); }}
            className="text-sm text-gray-500 hover:text-gray-300 transition-colors mt-2"
          >
            {w('tryAgain')}
          </button>
        </div>
      </div>
    );
  }

  // A608: a manager — the web dashboard, by email and password.
  if (useDashboard) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="bg-gray-900 border border-gray-700 rounded-2xl p-8 max-w-sm w-full text-center space-y-4" data-testid="pos-use-dashboard">
          <h2 className="text-white font-bold text-lg">{w('signInDashboardFirst')}</h2>
          <p className="text-gray-400 text-sm">{useDashboard}</p>
          <a href="/login" className="block w-full bg-swift hover:bg-swift-light text-gray-950 rounded-xl py-2.5 text-sm font-semibold">
            {w('goToDashboard')}
          </a>
          <button onClick={() => { setUseDashboard(''); setError(''); }}
            className="text-sm text-gray-500 hover:text-gray-300 transition-colors">
            {w('back')}
          </button>
        </div>
      </div>
    );
  }

  // A391: the code step (owners and managers).
  if (otp) {
    return (
      <div style={st.root}>
        <div style={st.header}>
          <div style={st.logo}><span>⚡</span><span style={st.logoText}>ZapTill</span></div>
        </div>
        <div style={st.main}>
          <div style={{ ...st.card, alignItems: 'stretch' }}>
            <OtpCodeStep
              prompt={otp} code={otpCode} setCode={setOtpCode} remember={remember} setRemember={setRemember}
              loading={loading} error={error}
              onSubmit={() => { void handleLogin(email, pin, { otp_code: otpCode, otp_remember: remember, otp_use_email: otp?.method === 'email' }); }}
              onResend={() => { void handleLogin(email, pin, { otp_resend: true, otp_use_email: true }); }}   /* A403: for an authenticator user, the code by email */
              onBack={() => { setOtp(null); setOtpCode(''); setPin(''); setError(''); }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={st.root}>
      <div style={st.header}>
        {tenant.status === 'found'
          ? <TenantBrand tenant={tenant.tenant} fit />
          : tenant.status === 'loading'
            ? <div style={{ height: 60 }} aria-hidden data-testid="tenant-loading" />   // 0.6.36: no flash of ZapTill
            : <div style={st.logo}><span>⚡</span><span style={st.logoText}>ZapTill</span></div>}
      </div>
      <div style={st.main}>
        <div style={st.card}>
          {business?.name && tenant.status !== 'found' && (
            // Owner, 2026-12-21: the business's names in the owner's order.
            <div style={st.bizPill}>
              {nameLines.map((n) => (
                <div key={n.english ? 'en' : 'second'} data-testid={n.english ? 'pos-business-name' : 'pos-business-name-second'}
                  dir={n.dir} lang={n.lang}>{n.text}</div>
              ))}
            </div>
          )}
          <h2 style={st.title}>{w('staffLogin')}</h2>
          <p style={st.subtitle}>{w('emailAndPin')}</p>

          <div style={st.emailWrap}>
            <input ref={emailRef} type="email" placeholder="your@email.com" value={email}
              onChange={e => { setEmail(e.target.value); setError(''); setPin(''); }}
              disabled={loading} style={st.emailInput} autoComplete="email" autoFocus />
          </div>

          <div style={{ ...st.dotsRow, ...(shake ? st.shake : {}), opacity: pinReady ? 1 : 0.3 }}>
            {Array.from({ length: Math.max(PIN_MIN, pin.length) }).map((_, i) => (
              <div key={i} style={{
                ...st.dot,
                ...(i < pin.length ? (successName ? st.dotSuccess : st.dotFilled) : {}),
              }} />
            ))}
          </div>

          {pin.length >= PIN_MIN && !successName && (
            <button style={st.confirmBtn} onClick={pressConfirm} disabled={loading || !pinReady}>
              {w('confirmPin')}
            </button>
          )}

          <div style={{ ...st.errorText, opacity: error ? 1 : 0 }}>{error || ' '}</div>
          {successName && <div style={st.successText}>✓ {successName}</div>}

          <div style={{ ...st.keypad, opacity: pinReady ? 1 : 0.3, pointerEvents: pinReady ? 'auto' : 'none' }}>
            {keys.map((k, i) => {
              if (k === '') return <div key={i} />;
              const isBack = k === '⌫';
              return (
                <button key={i} disabled={loading}
                  style={{ ...st.key, ...(isBack ? st.keyBack : {}), ...(loading ? { opacity: 0.4, cursor: 'not-allowed' } : {}) }}
                  onClick={() => isBack ? pressBackspace() : pressDigit(k)}
                  onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLButtonElement).style.background = isBack ? 'rgba(255,255,255,0.05)' : '#334155'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = isBack ? 'transparent' : '#1e293b'; }}>
                  {loading && !isBack ? '' : k}
                </button>
              );
            })}
          </div>

          {!pinReady && <p style={{ fontSize: 11, color: '#475569', marginTop: 10, textAlign: 'center' }}>{w('emailFirst')}</p>}

          {loading && (
            <div style={st.loadingRow}>
              <div style={st.spinner} />
              <span style={{ fontSize: 13, color: '#64748b' }}>{w('verifying')}</span>
            </div>
          )}
        </div>
      </div>
      <style>{`
        @keyframes shake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-8px)} 40%{transform:translateX(8px)} 60%{transform:translateX(-6px)} 80%{transform:translateX(6px)} }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

// Owner, 2026-10-17: the sign-in fits every screen — on a laptop the keypad was cut off below the fold. Spacing, the
// client's logo and the keys shrink with the screen's height (clamp on vh) down to sizes still easy to tap; 16 px gutter.
const st: Record<string, React.CSSProperties> = {
  root: { minHeight: '100dvh', background: 'linear-gradient(135deg,#0f172a 0%,#1e293b 60%,#0f172a 100%)', display: 'flex', flexDirection: 'column', color: '#f1f5f9' },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(8px, 2.5vh, 24px) 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' },
  logo: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 18 },
  logoText: { fontWeight: 700, letterSpacing: '-0.5px' },
  main: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(8px, 3vh, 40px) 16px' },
  card: { background: '#1e293b', border: '1px solid #334155', borderRadius: 20, padding: 'clamp(14px, 3.5vh, 36px) clamp(16px, 5vw, 32px)', width: '100%', maxWidth: 380, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 24px 64px rgba(0,0,0,0.4)' },
  bizPill: { background: 'rgb(var(--act-fill, 59 130 246) / 0.1)', border: '1px solid rgb(var(--act-fill, 59 130 246) / 0.2)', borderRadius: 20, padding: '4px 14px', fontSize: 12, color: '#93c5fd', fontWeight: 600, marginBottom: 'clamp(8px, 2vh, 20px)' },
  title: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.5px', margin: '0 0 6px', color: '#f1f5f9', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#64748b', margin: '0 0 clamp(10px, 2.5vh, 22px)', textAlign: 'center' },
  emailWrap: { width: '100%', marginBottom: 'clamp(10px, 2vh, 20px)' },
  emailInput: { width: '100%', background: '#0f172a', border: '1px solid #334155', borderRadius: 10, padding: '11px 14px', color: '#f1f5f9', fontSize: 14, outline: 'none', boxSizing: 'border-box' } as React.CSSProperties,
  dotsRow: { display: 'flex', gap: 12, marginBottom: 10, transition: 'opacity 0.2s' },
  shake: { animation: 'shake 0.5s ease' },
  dot: { width: 14, height: 14, borderRadius: '50%', border: '2px solid #334155', background: 'transparent', transition: 'all 0.15s ease' },
  dotFilled: { background: 'rgb(var(--act-fill, 59 130 246))', borderColor: 'rgb(var(--act-fill, 59 130 246))', boxShadow: '0 0 8px rgb(var(--act-fill, 59 130 246) / 0.5)' },
  dotSuccess: { background: '#22c55e', borderColor: '#22c55e', boxShadow: '0 0 8px rgba(34,197,94,0.5)' },
  confirmBtn: { marginBottom: 8, padding: '8px 24px', background: 'rgb(var(--act-strong, 29 78 216))', border: 'none', borderRadius: 10, color: 'rgb(var(--act-on, 255 255 255))', fontSize: 13, fontWeight: 700, cursor: 'pointer' },
  errorText: { fontSize: 12, color: '#f87171', marginBottom: 4, height: 16, transition: 'opacity 0.2s', textAlign: 'center' },
  successText: { fontSize: 14, color: '#4ade80', marginBottom: 8, fontWeight: 600, textAlign: 'center' },
  keypad: { display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 'clamp(6px, 1vh, 8px)', marginTop: 'clamp(6px, 1.2vh, 12px)', width: '100%', transition: 'opacity 0.2s' },
  key: { background: '#1e293b', border: '1px solid #334155', borderRadius: 10, color: '#f1f5f9', fontSize: 20, fontWeight: 600, height: 'clamp(42px, 6.5vh, 56px)', cursor: 'pointer', transition: 'background 0.12s ease', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  keyBack: { background: 'transparent', border: '1px solid transparent', color: '#94a3b8', fontSize: 18 },
  loadingRow: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 16 },
  spinner: { width: 16, height: 16, border: '2px solid #334155', borderTopColor: 'rgb(var(--act-fill, 59 130 246))', borderRadius: '50%', animation: 'spin 0.8s linear infinite' },
};
