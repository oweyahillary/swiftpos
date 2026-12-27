/**
 * JoinScreen — the technician joins this tablet to a business and branch (Till stage 1, docs/designs/ANDROID-APP-DESIGN.md §4.3).
 * Owner, 2026-11-05: "joining should be done by a tech"; ZapTill recommends a dedicated branch server, but most clients
 * have none — so both ways, the server first when one answers:
 *
 *   1. a branch server heard on the shop network → "Join the <name> server at <address>?", the security code to compare
 *      with the server's screen, then someone at the server presses Allow (the desktop's A427 flow, unchanged);
 *   2. none (or the technician prefers) → "Enter the enrolment code from ZapTill": the business ID and the one-time code
 *      issued in the admin portal for this branch (A69).
 * Either way the tablet gets its OWN session (A415) and takes a POS seat (role 'till', Q2).
 *
 * In the phone's language when ZapTill has it (ShopLanguages — no business language is known before joining), with
 * the toggle back to English (words/device.ts).
 */
import { useEffect, useRef, useState } from 'react';
import { CloudError } from '../../cloud/client';
import { deviceId, joinWithCode, type PosSession } from '../../shop/tillSession';
import { findServers, joinThroughServer, serverIdentity } from '../../shop/branchServer';
import { joinFormReason, joinRefusalReason, type FoundServer } from '../../shop/rules';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';
import type { Say } from '@zaptill/core/words/define';
import { ShopPage } from './ShopLanguages';
import { SLOT, sentenceWith } from '../sentence';

type ServerStep =
  | { kind: 'searching' }
  | { kind: 'found'; servers: FoundServer[] }
  | { kind: 'checking'; server: FoundServer }
  | { kind: 'compare'; server: FoundServer; cert: string; code: string }
  | { kind: 'waiting'; server: FoundServer; code: string };

type DeviceSay = Say<(typeof DEVICE_WORDS)['en']>;

/** Why a join failed: the cloud's known refusals in the tablet's language, anything else as it came. */
function why(e: unknown, w: DeviceSay): string {
  if (e instanceof CloudError) { const r = joinRefusalReason(e.code); return r ? w(r) : e.message; }
  return e instanceof Error ? e.message : String(e);
}

interface JoinProps { version: string; online: boolean; onJoined: (till: PosSession) => void; onReset: () => Promise<void> }

export default function JoinScreen(props: JoinProps) {
  return <ShopPage><Join {...props} /></ShopPage>;
}

function Join({ version, online, onJoined, onReset }: JoinProps) {
  const w = useWords(DEVICE_WORDS);
  const [posName, setPosName] = useState('');
  const [step, setStep] = useState<ServerStep>({ kind: 'searching' });
  const [businessId, setBusinessId] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [devId, setDevId] = useState('');
  const wanted = useRef(true);
  useEffect(() => () => { wanted.current = false; }, []);
  // This POS's device id, shown so a technician can confirm a reinstall kept the SAME id (so it rejoins its seat, A182).
  useEffect(() => { void deviceId().then(setDevId).catch(() => {}); }, []);

  const search = async () => {
    setProblem(''); setStep({ kind: 'searching' });
    setStep({ kind: 'found', servers: await findServers() });
  };
  useEffect(() => { void search(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const needName = () => { if (posName.trim()) return false; setProblem(w('needName')); return true; };

  const pickServer = async (server: FoundServer) => {
    if (needName()) return;
    setProblem(''); setStep({ kind: 'checking', server });
    try { setStep({ kind: 'compare', server, ...(await serverIdentity(server)) }); }
    catch (e) { setProblem(why(e, w)); void search(); }
  };

  const askServer = async (s: Extract<ServerStep, { kind: 'compare' }>) => {
    setBusy(true); setProblem('');
    try {
      wanted.current = true;
      const till = await joinThroughServer(s.server, { cert: s.cert, code: s.code }, posName, version,
        () => setStep({ kind: 'waiting', server: s.server, code: s.code }), () => wanted.current);
      onJoined(till);
    } catch (e) {
      setProblem(why(e, w));
      void search();
    } finally { setBusy(false); }
  };

  const joinByCode = async () => {
    const p = joinFormReason(businessId, code, posName);
    if (p) { setProblem(w(p)); return; }
    setBusy(true); setProblem('');
    try { onJoined(await joinWithCode({ businessId, code, posName, appVersion: version })); }
    catch (e) { setProblem(why(e, w)); }
    finally { setBusy(false); }
  };

  return (
    <main className="screen">
      <header className="brand"><span className="mark" aria-hidden="true">Z</span><span>{w('brandShopPos')}</span></header>
      <LanguageToggle className="ghost" />
      <h1>{w('joinTitle')}</h1>
      <p className="note">{w('joinNote')}</p>
      {!online && <p className="problem">{w('noInternet')}</p>}

      <section className="card">
        <label className="field">
          <span>{w('namePos')}</span>
          <input value={posName} maxLength={60} placeholder={w('namePlaceholder')} onChange={(e) => setPosName(e.target.value)} />
        </label>
      </section>

      <section className="card" data-testid="join-server">
        <h2>{w('serverTitle')}</h2>
        {step.kind === 'searching' && <p className="note">{w('searching')}</p>}
        {step.kind === 'found' && step.servers.length === 0 && (
          <p className="note">{w('noServer')}</p>
        )}
        {step.kind === 'found' && step.servers.map((s) => (
          <button key={s.url} className="choice" disabled={busy} onClick={() => void pickServer(s)}>
            <span className="choice-title">{w('joinServer', { name: s.server || s.business || w('branch'), ip: s.ip })}</span>
            {s.business && <span className="choice-detail">{s.business}</span>}
          </button>
        ))}
        {step.kind === 'checking' && <p className="note">{w('checking', { ip: step.server.ip })}</p>}
        {step.kind === 'compare' && (
          <>
            <p className="lead">{sentenceWith(w('securityCode', { code: SLOT }), <strong className="code">{step.code}</strong>)}</p>
            <p>{sentenceWith(w('compareHint', { allow: SLOT }), <strong>{w('allow')}</strong>)}</p>
            <div className="actions">
              <button className="primary" disabled={busy} onClick={() => void askServer(step)}>{w('askJoin')}</button>
              <button className="ghost" disabled={busy} onClick={() => void search()}>{w('back')}</button>
            </div>
          </>
        )}
        {step.kind === 'waiting' && (
          <>
            <p className="lead">{sentenceWith(w('waitingAllow', { allow: SLOT }), <strong>{w('allow')}</strong>)}</p>
            <p className="note">{w('waitingNote', { code: step.code })}</p>
            <button className="ghost" onClick={() => { wanted.current = false; }}>{w('cancel')}</button>
          </>
        )}
        {step.kind === 'found' && <button className="ghost" disabled={busy} onClick={() => void search()}>{w('searchAgain')}</button>}
      </section>

      <section className="card" data-testid="join-code">
        <h2>{w('codeTitle')}</h2>
        <p className="note">{w('codeNote')}</p>
        <label className="field"><span>{w('businessId')}</span>
          <input value={businessId} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setBusinessId(e.target.value)} />
        </label>
        <label className="field"><span>{w('enrolCode')}</span>
          <input value={code} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary" disabled={busy || !online} onClick={() => void joinByCode()}>{busy ? w('joining') : w('join')}</button>
        </div>
      </section>

      {problem && <p className="problem" role="alert">{problem}</p>}

      <section className="card">
        <p className="note">{w('appVersion', { version })} · {w('wrongDevice')} <button className="text-button" onClick={() => void onReset()}>{w('resetApp')}</button></p>
        {devId && <p className="note">{sentenceWith(w('deviceId', { id: SLOT }), <code className="code">{devId}</code>)}</p>}
      </section>
    </main>
  );
}
