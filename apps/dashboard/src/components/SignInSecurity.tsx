import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_ACCOUNT_WORDS } from '@zaptill/core/words/office/settings/account';

/**
 * SignInSecurity — A391: my sign-in code, for owners (Settings › Users and access › My sign-in) and managers (Manager
 * dashboard › My sign-in). Both enter a 6-digit code at every web sign-in — A398: when the admin portal has turned
 * 'Sign-in codes' on for the client (off by default).
 *
 * Owner, 2026-10-04: "OTP enabling both admin portal and dashboard" — by email or an authenticator app, "Both, user
 * picks". Email is the default (nothing to set up); an authenticator app is set up here from a QR code.
 */
interface Info { method: 'email' | 'totp'; email: string; enabled?: boolean }
interface Setup { qr_svg: string; secret: string; setup_token: string }

/** A sentence with one piece drawn in place of the marker (a bold +, a code). */
const MARK = '\u0001';
function withPiece(text: string, piece: React.ReactNode) {
  const [a, b = ''] = text.split(MARK);
  return <>{a}{piece}{b}</>;
}

export default function SignInSecurity() {
  const w = useWords(SETTINGS_ACCOUNT_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [info, setInfo] = useState<Info | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = () => api.get<Info>('/api/auth/otp').then(setInfo).catch((e) => setError(e?.message ?? w('couldNotLoad')));
  useEffect(() => { void load(); }, []);

  const start = async () => {
    setBusy(true); setError(''); setDone(''); setCode('');
    try { setSetup(await api.post<Setup>('/api/auth/otp/totp/start', {})); }
    catch (e: any) { setError(e?.message ?? w('couldNotStart')); }
    finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!setup) return;
    setBusy(true); setError('');
    try {
      await api.post('/api/auth/otp/totp/confirm', { setup_token: setup.setup_token, code });
      setSetup(null); setCode(''); setDone(w('appOn'));
      await load();
    } catch (e: any) { setError(e?.message ?? w('codeWrong')); }
    finally { setBusy(false); }
  };
  const useEmail = async () => {
    if (!window.confirm(w('confirmEmail'))) return;
    setBusy(true); setError('');
    try { await api.post('/api/auth/otp/email', {}); setDone(w('emailOn')); await load(); }
    catch (e: any) { setError(e?.message ?? w('couldNotSave')); }
    finally { setBusy(false); }
  };

  const option = (k: Info['method'], title: string, text: string) => {
    const on = info?.method === k;
    return (
      <div key={k} className={`flex gap-3 rounded-xl border px-4 py-3 ${on ? 'border-swift bg-swift/10' : 'border-gray-700'}`}>
        <span className={`mt-1 h-3.5 w-3.5 flex-shrink-0 rounded-full border-2 ${on ? 'border-swift bg-swift' : 'border-gray-500'}`} />
        <div>
          <div className="text-sm font-semibold text-white">{title}{on ? w('inUse') : ''}</div>
          <div className="mt-0.5 text-xs text-gray-400">{text}</div>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-2xl space-y-4" data-testid="signin-security">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('mySignIn')}</h2>
        {/* A398 / A491: sign-in codes are switched on or off by the owner (Settings › Business › POS options, settings.pos). */}
        <p className="text-sm text-gray-400">{info && info.enabled === false
          ? w('codesOff')
          : w('codesOn')}</p>
      </div>
      {info && (
        <div className="grid gap-2">
          {option('email', w('email'), w('emailNote', { email: info.email }))}
          {option('totp', w('app'), w('appNote'))}
        </div>
      )}
      {setup ? (
        <div className="flex flex-wrap items-start gap-5 rounded-xl border border-gray-700 bg-gray-800/50 p-4">
          <div className="w-44 flex-shrink-0 overflow-hidden rounded-lg" data-testid="otp-qr"
            dangerouslySetInnerHTML={{ __html: setup.qr_svg }} />
          <div className="min-w-[220px] flex-1 space-y-3">
            <p className="text-xs leading-relaxed text-gray-400">
              {withPiece(w('step1', { plus: MARK }), <b className="text-white">+</b>)}<br />
              {withPiece(w('cantScan', { key: MARK }), <code dir="ltr" className="break-all text-white">{setup.secret}</code>)}<br />
              {w('step2')}
            </p>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} placeholder="123456" dir="ltr"
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
              className="w-44 rounded-xl border border-gray-700 bg-gray-900 px-4 py-2 text-lg tracking-[0.4em] text-white focus:border-swift focus:outline-none" />
            <div className="flex gap-2">
              <button disabled={busy || code.length !== 6} onClick={confirm}
                className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">
                {busy ? w('checking') : w('turnOn')}
              </button>
              <button disabled={busy} onClick={() => { setSetup(null); setError(''); }}
                className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-700 hover:text-white">{c('cancel')}</button>
            </div>
          </div>
        </div>
      ) : info && (
        <div className="flex flex-wrap gap-2">
          <button disabled={busy} onClick={start}
            className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">
            {info.method === 'totp' ? w('setUpNewPhone') : w('useApp')}
          </button>
          {info.method === 'totp' && (
            <button disabled={busy} onClick={useEmail}
              className="rounded-xl border border-gray-700 px-4 py-2 text-sm text-gray-300 hover:text-white">{w('useEmail')}</button>
          )}
        </div>
      )}
      {done && <p className="text-sm text-swift-text">{done}</p>}
      {error && <p className="text-sm text-red-400">{error}</p>}
      <p className="text-xs text-gray-500">{w('lostPhone')}</p>
    </div>
  );
}
