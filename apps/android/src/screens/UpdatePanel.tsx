/**
 * UpdatePanel — "Check for updates" and, when the cloud offers the approved version, "Update" (updates/updater.ts).
 * Checked once when the screen opens; again on the button. In the tablet's language (words/device.ts).
 */
import { useEffect, useState } from 'react';
import type { DeviceMode } from '../device/mode';
import { checkForUpdate, installUpdate, type InstallStep, type UpdateCheck } from '../updates/updater';
import { sizeLabel, updateSummaryKey } from '../updates/words';
import { DEVICE_WORDS } from '@zaptill/core/words/device';
import { useWords } from '@zaptill/ui/i18n';

const STEP_WORDS = { permission: 'stepPermission', downloading: 'stepDownloading', installing: 'stepInstalling' } as const satisfies Record<InstallStep, string>;

export default function UpdatePanel({ mode, version }: { mode: DeviceMode; version: string }) {
  const w = useWords(DEVICE_WORDS);
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<InstallStep | null>(null);

  const run = async () => {
    setBusy(true); setProblem(''); setStep(null);
    try { setCheck(await checkForUpdate(mode, version)); }
    catch (e) { setCheck(null); setProblem(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  useEffect(() => { void run(); }, [mode, version]);   // eslint-disable-line react-hooks/exhaustive-deps

  const update = async () => {
    if (check?.verdict.kind !== 'ready') return;
    setBusy(true); setProblem('');
    try { await installUpdate(mode, check.verdict.offer, setStep); }
    catch (e) { setStep(null); setProblem(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const ready = check?.verdict.kind === 'ready' ? check.verdict.offer : null;
  const summary = check ? updateSummaryKey(check.verdict, check.status) : null;
  return (
    <section className="card">
      <h2>{w('updates')}</h2>
      {busy && !step && <p className="note">{w('askingZaptill')}</p>}
      {summary && <p>{w(summary.key, { version: summary.version ?? '' })}</p>}
      {check?.status.warning && <p className="note">{check.status.warning}</p>}
      {problem && <p className="problem">{problem}</p>}
      {step && <p className="note">{w(STEP_WORDS[step])}</p>}
      <div className="actions">
        {ready && <button className="primary" disabled={busy} onClick={update}>{w('updateTo', { version: ready.version })} {sizeLabel(ready.size) && `(${sizeLabel(ready.size)})`}</button>}
        <button className="ghost" disabled={busy} onClick={run}>{w('checkUpdates')}</button>
      </div>
    </section>
  );
}
