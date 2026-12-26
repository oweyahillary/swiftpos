import { useEffect, useState } from 'react';
import { posApi } from '../lib/posApi';
import ServerKeepRunning from '../components/ServerKeepRunning';   // A435
import TillVersionsPanel from '../components/TillVersionsPanel';   // A443
import LanSecurityRow from '../components/LanSecurityRow';   // A489
import UpdateDiagnosticsPanel from '../components/UpdateDiagnosticsPanel';   // A496
import TechFindServer from '../components/TechFindServer';   // A502
import BranchSyncPanel from '../components/BranchSyncPanel';   // A501
import ServerDistributionPanel from '../components/ServerDistributionPanel';   // A534 (A23)
import DrawersCopyPanel from '../components/DrawersCopyPanel';   // A542
import AttendanceDevicesPanel from '../components/AttendanceDevicesPanel';   // A599
import HistoryUploadPanel from '../components/HistoryUploadPanel';   // A602
import CustomerScreenPanel from '../components/CustomerScreenPanel';   // A606
import type { TechSession, TechStatus, BackupCheck } from '../lib/posApi';
import BrandingEditor from './BrandingEditor';
import { TECH_SECTIONS, initialTechSection, rememberTechSection, type TechSection } from '../lib/techMenu';   // A622

interface Props {
  onExit: () => void;   // close session -> back to PIN pad
}

function fmtRemaining(ms: number): string {
  if (ms <= 0) return 'expired';
  const m = Math.floor(ms / 60000);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

// A600 → owner, 2026-11-09: restore moved here from the Manager panel. Human-sized file size for the restore summary.
const size = (b: number | null | undefined) => (b == null ? '' : b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const whenLocal = (iso: string | null | undefined) => { if (!iso) return 'never'; try { return new Date(iso).toLocaleString(); } catch { return iso; } };

// Friendly name for a device role, for anything the user reads. `node`/`office` ARE the branch server — never show the raw
// word "node" (owner, 2026-12-14); and never the raw "till" (A586) — a till is a point of sale.
const roleLabel = (role: string | null | undefined): string =>
  role === 'node' || role === 'office' ? 'Branch server' : role === 'till' ? 'Point of sale' : '—';

export default function TechPage({ onExit }: Props) {
  const [session, setSession] = useState<TechSession | null>(null);
  const [status, setStatus] = useState<TechStatus | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  // A622: one section at a time, from the menu at the top.
  const [section, setSection] = useState<TechSection>(initialTechSection);
  const pick = (id: TechSection) => { setSection(id); rememberTechSection(id); window.scrollTo({ top: 0 }); };

  const load = async () => {
    const s = await posApi.tech.getSession();
    if (!s) { onExit(); return; }       // session expired/closed -> leave
    setSession(s);
    setStatus(await posApi.tech.status().catch(() => null));
  };

  useEffect(() => { load(); }, []);
  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      posApi.tech.getSession().then(s => { if (!s) onExit(); });   // auto-leave on expiry
    }, 1000 * 30);
    return () => clearInterval(t);
  }, []);

  const exit = async () => { await posApi.tech.closeSession(); onExit(); };

  // A415: rejoin this till to its business with a fresh enrolment code from ZapTill — instead of resetting it. Sales
  // waiting to sync, shifts, the menu and settings all stay on the till.
  const [rejoinBiz, setRejoinBiz] = useState('');
  const [rejoinCode, setRejoinCode] = useState('');
  const [rejoinMsg, setRejoinMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rejoin = async () => {
    setRejoinMsg(null);
    if (!rejoinBiz.trim() || !rejoinCode.trim()) { setRejoinMsg({ ok: false, text: 'Enter the business ID and the code.' }); return; }
    setBusy('rejoin');
    try {
      const out = await posApi.auth.rejoin(rejoinBiz.trim(), rejoinCode.trim());
      setRejoinCode('');
      setRejoinMsg({ ok: true, text: `Rejoined ${out.business?.name ?? 'the business'}. Everything on this POS was kept; it is syncing now.` });
      await load();
    } catch (e: any) {
      setRejoinMsg({ ok: false, text: String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
    } finally { setBusy(''); }
  };

  // Device reset. Two stages on purpose: nothing is offered until we know what
  // would be destroyed, and the destructive button is only reachable after the
  // technician has been shown the number.
  const [resetInfo, setResetInfo] = useState<null | {
    terminalCode: string | null; deviceRole: string | null;
    unsyncedOrders: number; unsyncedValue: number; openShifts: number; safe: boolean;
  }>(null);
  const [resetTyped, setResetTyped] = useState('');

  // Read-only DB console
  const [querySql, setQuerySql] = useState('');
  const [queryErr, setQueryErr] = useState('');
  const [queryRes, setQueryRes] = useState<null | {
    columns: string[]; rows: unknown[][]; rowCount: number;
    truncated: boolean; maskedColumns: string[];
  }>(null);
  const [maint, setMaint] = useState<null | { last_backup_at: string | null; last_backup_status: string | null;
    backup_dir: string; last_prune_at: string | null; retention_days: number;
    same_disk?: boolean; custom_dir?: boolean; keep?: number }>(null);
  const [backupMsg, setBackupMsg] = useState('');
  // A600 → owner, 2026-11-09 ("move restore to tech — a manager should not handle such works, they can mess big time"):
  // restore lives here now (the Manager Backup panel was removed). A tech session is already allowed to restore
  // (backupService.assertMayRestore short-circuits on an open tech session), so the backup:* handlers work unchanged.
  const [restoreCheck, setRestoreCheck] = useState<BackupCheck | null>(null);
  const [restoreTyped, setRestoreTyped] = useState('');
  const [restoreMsg, setRestoreMsg] = useState('');
  useEffect(() => { posApi.tech.maintenance().then(setMaint).catch(() => {}); }, []);
  const [roleMsg, setRoleMsg] = useState('');
  const promote = async () => {
    setBusy('promote'); setRoleMsg('');
    try {
      const r = await posApi.tech.promoteToNode();
      setRoleMsg(r.ok ? `Promoted. Branch access code: ${r.secret} — ${r.note}` : (r.error ?? 'failed'));
      load();
    } finally { setBusy(''); }
  };

  // A380: choose where the backups go (a USB drive, a second disk) — a backup is written there at once to prove it.
  const changeBackupDir = async (useDefault: boolean) => {
    setBackupMsg('');
    const dir = useDefault ? null : await posApi.tech.chooseBackupDir();
    if (!useDefault && !dir) return;   // cancelled
    setBusy('backupdir');
    try {
      const r = await posApi.tech.setBackupDir(dir);
      setBackupMsg(r.ok ? `Backups now go to ${r.dir} — one was written there just now.` : (r.error ?? 'failed'));
      posApi.tech.maintenance().then(setMaint).catch(() => {});
    } finally { setBusy(''); }
  };

  const runBackup = async () => {
    setBusy('backup'); setBackupMsg('');
    try {
      const r = await posApi.tech.backupNow();
      setBackupMsg(r.ok ? `Done — ${r.path}` : (r.error ?? 'failed'));
      posApi.tech.maintenance().then(setMaint).catch(() => {});
    } finally { setBusy(''); }
  };

  // Restore (A600, moved here 2026-11-09). Pick a backup file → main checks it (this business, not damaged, not newer,
  // not another POS with sales here) → type RESTORE → main takes a safety copy and restarts into the swap.
  const pickRestore = async () => {
    setBusy('restore-pick'); setRestoreCheck(null); setRestoreTyped(''); setRestoreMsg('');
    try { setRestoreCheck(await posApi.backup.chooseRestoreFile()); }
    catch (e: any) { setRestoreMsg(e?.message ?? 'The file could not be checked.'); }
    finally { setBusy(''); }
  };
  const doRestore = async () => {
    if (!restoreCheck?.ok || !restoreCheck.token) return;
    setBusy('restore-go'); setRestoreMsg('');
    try {
      const r = await posApi.backup.restore(restoreCheck.token, restoreTyped);
      if (r.ok) setRestoreMsg('Restoring — ZapTill restarts now. A safety copy of the data from before is kept.');
      else { setRestoreMsg(r.error ?? 'The backup was not restored.'); setBusy(''); }
    } catch (e: any) { setRestoreMsg(e?.message ?? 'The backup was not restored.'); setBusy(''); }
  };

  const runQuery = async () => {
    setBusy('query'); setQueryErr(''); setQueryRes(null);
    try {
      const r = await posApi.tech.query(querySql);
      if (r.ok === true) setQueryRes(r.result);
      else setQueryErr((r as { ok: false; error: string }).error);
    } catch (e: any) {
      setQueryErr(e?.message ?? 'Query failed');
    } finally { setBusy(''); }
  };

  const previewReset = async () => {
    setBusy('Checking');
    try { setResetInfo(await posApi.config.resetPreview()); }
    catch (e: any) { setMsg(e?.message ?? 'Could not check this device.'); }
    finally { setBusy(''); }
  };

  const doReset = async () => {
    setBusy('Resetting');
    try {
      await posApi.tech.logAction('tech.device.reset', {
        terminal: resetInfo?.terminalCode, unsynced: resetInfo?.unsyncedOrders,
      });
      await posApi.config.reset(false);   // never force — the guard is the point
    } catch (e: any) {
      setMsg(e?.message ?? 'Reset failed.');
      setBusy('');
    }
  };

  const runDiag = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setMsg('');
    try { await fn(); setMsg(`${label} ✓`); }
    catch (e: any) { setMsg(`${label} failed: ${e?.message ?? 'error'}`); }
    finally { setBusy(''); }
  };

  const testPrinters = () => runDiag('Printer scan', async () => {
    const list = await posApi.print.list();
    await posApi.tech.logAction('tech.printer.scan', { count: list.length });
    setMsg(`Found ${list.length} printer(s)`);
  });

  const forceSync = () => runDiag('Sync', async () => {
    await posApi.sync.trigger();
    await posApi.tech.logAction('tech.sync.trigger');
    setStatus(await posApi.tech.status().catch(() => null));
  });

  const retryFailed = () => runDiag('Retry failed', async () => {
    await posApi.sync.retryFailed();
    await posApi.tech.logAction('tech.sync.retryFailed');
    setStatus(await posApi.tech.status().catch(() => null));
  });

  // A178: a REAL reachability probe (reaches the server), not the net.isOnline() badge.
  const [conn, setConn] = useState<{ ok: boolean; status: number | null; ms: number; error?: string } | null>(null);
  const testConn = () => runDiag('Connection test', async () => {
    setConn(null);
    const r = await posApi.tech.testConnection();
    await posApi.tech.logAction('tech.connection.test', { ok: r.ok, status: r.status, ms: r.ms });
    setConn(r);
    setMsg(r.ok ? `Reachable — HTTP ${r.status ?? '—'} in ${r.ms}ms` : `Unreachable in ${r.ms}ms: ${r.error ?? 'no response'}`);
  });

  // A178: read the durable log on the device instead of hunting for %APPDATA%.
  const [log, setLog] = useState<string | null>(null);
  const viewLog = () => runDiag('Read log', async () => {
    const r = await posApi.tech.logTail(200);
    setLog(r.text || '(log is empty)');
  });
  // A519: "Send logs to support" — the last 24 h of the log (secrets removed) to the cloud; a reference for the phone.
  // Offline (or refused), say so and offer "Save log to file".
  const [support, setSupport] = useState<{ ok: boolean; text: string; offerSave: boolean } | null>(null);
  const sendLogs = async () => {
    setBusy('send-logs'); setSupport(null);
    try {
      const r: any = await posApi.tech.sendLogs();
      await posApi.tech.logAction('tech.logs.send', { ok: r.ok, reference: r.ok ? r.reference : undefined }).catch(() => {});
      setSupport(r.ok ? { ok: true, text: `Sent — reference ${r.reference}`, offerSave: false }
        : { ok: false, text: r.offline ? `Offline — ${r.message}` : String(r.message ?? 'The log could not be sent.'), offerSave: true });
    } catch (e: any) {
      setSupport({ ok: false, text: e?.message ?? 'The log could not be sent.', offerSave: true });
    } finally { setBusy(''); }
  };
  const saveLog = async () => {
    setBusy('save-log');
    try {
      const r = await posApi.tech.saveLog();
      if (r.ok) setSupport({ ok: true, text: `Saved to ${r.path}`, offerSave: false });
    } catch (e: any) {
      setSupport({ ok: false, text: e?.message ?? 'The log could not be saved.', offerSave: true });
    } finally { setBusy(''); }
  };
  const copyLog = async () => { try { await navigator.clipboard.writeText(log ?? ''); setMsg('Log copied'); } catch { setMsg('Copy failed'); } };

  const remaining = session ? session.expiresAt - now : 0;
  const dev = status?.device;
  const sync = status?.sync;

  return (
    <div className="min-h-screen bg-[#080c14] text-white px-4 py-6">
      <div className="max-w-2xl mx-auto space-y-5">

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-amber-400">Technician mode</h1>
            <p className="text-xs text-gray-300">
              {session?.techName} · session ends in {fmtRemaining(remaining)}
            </p>
          </div>
          <button onClick={exit} className="bg-[#1e293b] hover:bg-[#26344b] text-gray-200 rounded-lg px-4 py-2 text-sm">
            End session
          </button>
        </div>

        {/* A622: the menu — stays in view; one section shows at a time */}
        <nav className="sticky top-0 z-10 -mx-4 px-4 py-2 bg-[#080c14]/95 backdrop-blur border-b border-[#1e293b] flex flex-wrap gap-1.5"
          aria-label="Technician sections" data-testid="tech-menu">
          {TECH_SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => pick(s.id)} aria-current={section === s.id ? 'page' : undefined}
              data-testid={`tech-menu-${s.id}`}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${section === s.id
                ? 'bg-amber-500 text-black' : 'bg-[#1e293b] text-gray-200 hover:bg-[#26344b]'}`}>
              {s.label}
            </button>
          ))}
        </nav>

        {section === 'device' && (<>
        {/* Device identity */}
        <section className="bg-[#0d1424] border border-[#1e293b] rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-3">Device</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <dt className="text-gray-300">Device ID</dt><dd className="font-mono text-gray-300 truncate">{dev?.device_id ?? '—'}</dd>
            <dt className="text-gray-300">Name</dt><dd className="text-gray-300">{dev?.device_name ?? '—'}</dd>
            <dt className="text-gray-300">Role</dt><dd className="text-gray-300">{roleLabel(dev?.device_role)}</dd>
            <dt className="text-gray-300">Branch</dt><dd className="font-mono text-gray-300 truncate">{dev?.branch_id ?? '—'}</dd>
            <dt className="text-gray-300">Mode</dt><dd className="text-gray-300">{dev?.deploy_mode ?? '—'}</dd>
            <dt className="text-gray-300">Server</dt><dd className="font-mono text-gray-300 truncate">{dev?.server_url ?? '—'}</dd>
            {dev?.node_url && (<><dt className="text-gray-300">Branch server</dt><dd className="font-mono text-gray-300 truncate">{dev.node_url}</dd></>)}
            <LanSecurityRow />
            {status?.build && (<><dt className="text-gray-300">Build</dt><dd className="font-mono text-gray-300 truncate">{status.build.sha} · {status.build.time}</dd></>)}
          </dl>
        </section>

        {/* A606: the customer screen (a dual-screen POS) — on / off, which screen, identify, test */}
        <CustomerScreenPanel className="bg-[#0d1424] border-[#1e293b]" />
        </>)}

        {section === 'sync' && (<>
        {/* Sync health */}
        <section className="bg-[#0d1424] border border-[#1e293b] rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-3">Sync</h2>
          <div className="grid grid-cols-3 gap-3 text-center mb-4">
            <div className="bg-[#0a0f1a] rounded-lg py-3">
              <div className="text-lg font-bold text-white">{sync?.pending ?? '—'}</div>
              <div className="text-[10px] text-gray-300 uppercase tracking-wide">Pending</div>
            </div>
            <div className="bg-[#0a0f1a] rounded-lg py-3">
              <div className={`text-lg font-bold ${(sync?.failed ?? 0) > 0 ? 'text-red-400' : 'text-white'}`}>{sync?.failed ?? '—'}</div>
              <div className="text-[10px] text-gray-300 uppercase tracking-wide">Failed</div>
            </div>
            <div className="bg-[#0a0f1a] rounded-lg py-3">
              <div className={`text-lg font-bold ${sync?.online ? 'text-green-400' : 'text-gray-300'}`}>{sync?.online ? 'On' : 'Off'}</div>
              <div className="text-[10px] text-gray-300 uppercase tracking-wide">Online</div>
            </div>
          </div>
          {(sync?.pending ?? 0) > 0 && sync?.breakdown && (
            <p className="text-[11px] text-gray-400 -mt-2 mb-3">
              {[
                sync.breakdown.orders   ? `${sync.breakdown.orders} order` : '',
                sync.breakdown.shifts   ? `${sync.breakdown.shifts} shift` : '',
                sync.breakdown.days     ? `${sync.breakdown.days} day` : '',
                sync.breakdown.floats   ? `${sync.breakdown.floats} float` : '',
                sync.breakdown.expenses ? `${sync.breakdown.expenses} expense` : '',
              ].filter(Boolean).join(' · ')} waiting to push
            </p>
          )}
          <div className="flex gap-2">
            <button onClick={forceSync} disabled={!!busy} className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">Force sync</button>
            <button onClick={retryFailed} disabled={!!busy} className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">Retry failed</button>
          </div>
          {/* A531: change-triggered sync — how this till takes changes, and each topic's last change applied */}
          {sync?.live && (
            <div className="mt-3 text-[11px] text-gray-300" data-testid="tech-live-sync">
              <div className="mb-1">
                Changes: {sync.live.mode === 'legacy' ? 'checked and pulled as before (the cloud keeps no change log)'
                  : sync.live.mode === 'unknown' ? 'starting'
                  : `as they happen (${sync.live.channel})`}
                {sync.live.waiting > 0 ? ` · ${sync.live.waiting} look/setup change(s) wait for an idle moment` : ''}
              </div>
              {/* A542: the push line at a glance (A531 liveSync status) */}
              {sync.live.push && sync.live.mode === 'direct' && (
                <div className="mb-1 text-gray-400" data-testid="tech-push-line">
                  Push line: {sync.live.push.since ? `connected since ${new Date(sync.live.push.since).toLocaleString()}`
                    : `down — checking every ${sync.live.push.fallbackEveryS ? `${sync.live.push.fallbackEveryS} s` : 'few minutes'} instead${sync.live.push.retryAt ? `, trying the line again at ${new Date(sync.live.push.retryAt).toLocaleTimeString()}` : ''}`}
                  {` · last ring: ${sync.live.push.lastRingAt ? new Date(sync.live.push.lastRingAt).toLocaleString() : 'none since start'}`}
                </div>
              )}
              <table className="w-full">
                <tbody>
                  {(sync.live.topics ?? []).map((t: { topic: string; seq: number | null; at: string | null; rows: number; bytes: number }) => (
                    <tr key={t.topic}>
                      <td className="pr-2 text-gray-400">{t.topic}</td>
                      <td className="pr-2">{t.seq === null ? '—' : `change ${t.seq}`}</td>
                      <td className="text-gray-400">{t.at ? new Date(t.at).toLocaleString() : 'nothing yet'}{t.rows ? ` · ${t.rows} row(s)` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {sync.live.lastFullAt && <div className="text-gray-400 mt-1">Whole catalogue: {new Date(sync.live.lastFullAt).toLocaleString()}</div>}
              {sync.live.error && <div className="text-amber-400 mt-1">{sync.live.error}</div>}
            </div>
          )}
          {/* A501: this till's conversation with its branch server, channel by channel, and its backlog */}
          {dev?.node_url && dev.device_role === 'till' && <BranchSyncPanel />}
          {/* A534 (A23): on the branch server — how far its distribution to the cloud is behind, and the runbook line */}
          {(dev?.device_role === 'node' || dev?.device_role === 'office') && <ServerDistributionPanel />}
          {/* A542: on the branch server — its copy of the branch's drawers (A535) */}
          {(dev?.device_role === 'node' || dev?.device_role === 'office') && <DrawersCopyPanel />}
          {/* A599: on the branch server with the 'attendance' flag on — the attendance devices (hidden entirely otherwise) */}
          {(dev?.device_role === 'node' || dev?.device_role === 'office') && <AttendanceDevicesPanel />}
        </section>
        </>)}

        {section === 'branch' && (<>
        {/* A415: Rejoin this till */}
        <section className="bg-[#0d1424] border border-[#1e293b] rounded-xl p-4" data-testid="tech-rejoin">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Rejoin this POS</h2>
          <p className="text-[11px] text-gray-400 mb-3">
            When this POS has lost its link to the business, enter the business ID and a new enrolment code from ZapTill
            (admin portal › client › Branches &amp; points of sale) for this POS&apos;s branch. Nothing on the POS is cleared: sales
            waiting to sync, shifts, the menu and settings stay.
          </p>
          <div className="space-y-2">
            <input value={rejoinBiz} onChange={(e) => setRejoinBiz(e.target.value)} placeholder="Business ID"
              className="w-full bg-[#0a0f1a] border border-[#1e293b] rounded-lg px-3 py-2 text-sm text-white font-mono" />
            <input value={rejoinCode} onChange={(e) => setRejoinCode(e.target.value.toUpperCase())} placeholder="Enrolment code"
              className="w-full bg-[#0a0f1a] border border-[#1e293b] rounded-lg px-3 py-2 text-sm text-white font-mono tracking-widest" />
            <button onClick={rejoin} disabled={!!busy}
              className="w-full bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
              {busy === 'rejoin' ? 'Rejoining…' : 'Rejoin this POS'}
            </button>
            {rejoinMsg && <p className={`text-[11px] ${rejoinMsg.ok ? 'text-action-300' : 'text-red-400'}`}>{rejoinMsg.text}</p>}
          </div>
        </section>
        </>)}

        {section === 'logs' && (<>
        {/* Diagnostics */}
        <section className="bg-[#0d1424] border border-[#1e293b] rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-3">Diagnostics</h2>
          <div className="flex gap-2">
            <button onClick={testPrinters} disabled={!!busy} className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">Scan printers</button>
            <button onClick={testConn} disabled={!!busy} className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">Test connection</button>
            <button onClick={viewLog} disabled={!!busy} className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">View log</button>
          </div>
          {/* A519: the log to ZapTill support, a reference to read out on the phone; offline → a file. */}
          <div className="flex gap-2 mt-2">
            <button onClick={sendLogs} disabled={!!busy} data-testid="tech-send-logs"
              className="flex-1 bg-action-700 hover:bg-action-600 disabled:opacity-40 text-white rounded-lg py-2 text-sm">
              {busy === 'send-logs' ? 'Sending…' : 'Send logs to support'}
            </button>
            {support?.offerSave && (
              <button onClick={saveLog} disabled={!!busy} data-testid="tech-save-log"
                className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
                Save log to file
              </button>
            )}
          </div>
          {support && (
            <p data-testid="tech-support-result" className={`mt-2 ${support.ok ? 'text-action-300 text-base font-semibold' : 'text-amber-400 text-xs'}`}>{support.text}</p>
          )}
          {conn && (
            <p className={`text-[11px] mt-3 ${conn.ok ? 'text-green-400' : 'text-red-400'}`}>
              {conn.ok ? `Server reachable — HTTP ${conn.status ?? '—'} in ${conn.ms}ms` : `Server UNREACHABLE in ${conn.ms}ms — ${conn.error ?? 'no response'} (the "Online" badge only means this machine has a network, not that it can reach the server)`}
            </p>
          )}
          {log !== null && (
            <div className="mt-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] text-gray-400">Last 200 log lines</span>
                <div className="flex gap-2">
                  <button onClick={copyLog} className="text-[11px] text-gray-300 hover:text-white underline">Copy</button>
                  <button onClick={() => setLog(null)} className="text-[11px] text-gray-300 hover:text-white underline">Hide</button>
                </div>
              </div>
              <pre className="bg-[#0a0f1a] border border-[#1e293b] rounded-lg p-2 text-[10px] text-gray-300 max-h-64 overflow-auto whitespace-pre-wrap">{log}</pre>
            </div>
          )}
          {/* Mode switch (offline<->web) lands in step 5 — placeholder so the slot is visible. */}
          <p className="text-[11px] text-gray-400 mt-3">Mode switch (offline ↔ web) arrives with the sync bridge.</p>
        </section>
        </>)}

        {section === 'branch' && (<>
        {/* Branch role (Phase 3) */}
        <section className="bg-[#0d1424] border border-gray-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Branch role</h2>
          <p className="text-xs text-gray-400 mb-3">
            This machine: <span className="text-gray-200 font-medium">{roleLabel(dev?.device_role)}</span>
          </p>
          <p className="text-[11px] text-gray-500 mb-3" data-testid="branch-network-note">
            Network: put the branch server and its points of sale on a wired or separate network — not the customer Wi-Fi.
          </p>
          {dev?.device_role === 'till' && (
            <>
              <button onClick={promote} disabled={busy === 'promote'}
                className="w-full bg-amber-700/80 hover:bg-amber-600 disabled:opacity-40 text-white rounded-lg py-2 text-sm">
                {busy === 'promote' ? 'Promoting…' : 'Promote to branch server'}
              </button>
              <p className="text-[11px] text-gray-500 mt-1.5">
                Use when the branch server has failed. This POS already holds the branch data;
                afterwards, point each remaining POS here (below, on those points of sale).
              </p>
            </>
          )}
          {dev?.device_role && dev.device_role !== 'till' && <div className="mt-3"><ServerKeepRunning /></div>}
          {dev?.device_role === 'node' && <div className="mt-3"><TillVersionsPanel /></div>}   {/* A443 */}
          {/* A502: no address typed in — a till joins its branch server by finding it and being allowed there. */}
          <div className="mt-3"><TechFindServer isServer={!!dev?.device_role && dev.device_role !== 'till'} onJoined={load} /></div>
          {roleMsg && <p className={`text-xs mt-2 ${/fail|refused|No branch/i.test(roleMsg) ? 'text-red-400' : 'text-green-400'}`}>{roleMsg}</p>}
        </section>
        </>)}

        {/* A496: why this machine has (or has not) got its update */}
        {section === 'updates' && (
        <section className="bg-[#0d1424] border border-gray-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-2">Updates</h2>
          <UpdateDiagnosticsPanel />
        </section>
        )}

        {section === 'backups' && (<>
        {/* Backups & retention (Phase 2c) */}
        <section className="bg-[#0d1424] border border-gray-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Backups &amp; retention</h2>
          {maint ? (
            <div className="text-xs text-gray-400 space-y-1">
              <p>Last backup: <span className={/FAILED/.test(maint.last_backup_status ?? '') ? 'text-red-400' : 'text-gray-200'}>
                {maint.last_backup_at ? new Date(maint.last_backup_at).toLocaleString() : 'never'}</span>
                {maint.last_backup_status && <span> — {maint.last_backup_status}</span>}</p>
              <p>Backup folder: <span className="text-gray-300 font-mono" data-testid="backup-dir">{maint.backup_dir}</span>
                {maint.keep ? <span> · keeping the newest {maint.keep}</span> : null}</p>
              {maint.same_disk && (
                <p className="text-amber-300" data-testid="backup-same-disk">
                  These backups are on the same disk as the database — a failed disk or a stolen PC loses both. Choose a USB
                  drive or a second disk below.
                </p>
              )}
              <p>Replica retention: <span className="text-gray-300">{maint.retention_days} days</span>
                {maint.last_prune_at && <span> · last prune {new Date(maint.last_prune_at).toLocaleDateString()}</span>}</p>
            </div>
          ) : <p className="text-xs text-gray-500">Loading…</p>}
          <button
            onClick={runBackup} disabled={busy === 'backup'}
            className="mt-3 w-full bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
            {busy === 'backup' ? 'Backing up…' : 'Back up now'}
          </button>
          <div className="mt-2 flex gap-2">
            <button data-testid="choose-backup-dir" onClick={() => void changeBackupDir(false)} disabled={busy === 'backupdir'}
              className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
              {busy === 'backupdir' ? 'Writing a backup there…' : 'Choose backup folder…'}
            </button>
            {maint?.custom_dir && (
              <button onClick={() => void changeBackupDir(true)} disabled={busy === 'backupdir'}
                className="bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-300 rounded-lg py-2 px-3 text-sm">
                Use the default
              </button>
            )}
          </div>
          {backupMsg && <p className={`text-xs mt-2 ${/FAILED|failed/.test(backupMsg) ? 'text-red-400' : 'text-green-400'}`}>{backupMsg}</p>}
        </section>

        {/* Restore — A600, moved out of the Manager Backup panel on 2026-11-09 (owner: "a manager should not handle such
            works, they can mess big time"). Replaces this POS's database with a backup, then restarts. The word RESTORE
            is typed; main checks the file is this business's and takes a safety copy first. */}
        <section className="bg-[#0d1424] border border-red-900/40 rounded-xl p-4" data-testid="tech-restore">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Restore from a backup</h2>
          <p className="text-[11px] text-gray-400 mb-3">
            Puts a backup back in place of this POS&apos;s data, then restarts ZapTill. A safety copy of the current data is
            kept first. Only a backup of this business can be restored.
          </p>
          <button onClick={pickRestore} disabled={!!busy} data-testid="tech-restore-pick"
            className="w-full bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
            {busy === 'restore-pick' ? 'Checking the file…' : 'Choose a backup file…'}
          </button>

          {restoreCheck && !restoreCheck.ok && (
            <p className="text-xs text-red-400 mt-2" data-testid="tech-restore-refused">{restoreCheck.refusal}</p>
          )}
          {restoreCheck && restoreCheck.ok && restoreCheck.backup && (
            <div className="mt-3 space-y-2">
              <p className="text-xs text-gray-200">
                Backup made {whenLocal(restoreCheck.backup.taken_at)} · {size(restoreCheck.backup.bytes)}
                {restoreCheck.backup.business_name ? ` · ${restoreCheck.backup.business_name}` : ''}
                {restoreCheck.backup.pos_name ? ` · ${restoreCheck.backup.pos_name}` : ''}
              </p>
              <p className="text-[11px] text-gray-400">
                {restoreCheck.backup.orders} sale{restoreCheck.backup.orders === 1 ? '' : 's'} in it, the last {whenLocal(restoreCheck.backup.last_sale_at)}.
              </p>
              {restoreCheck.warnings.map((w) => <p key={w} className="text-[11px] text-amber-300">{w}</p>)}
              <label className="block text-[11px] text-gray-300">
                Type RESTORE to confirm
                <input value={restoreTyped} onChange={(e) => setRestoreTyped(e.target.value)} data-testid="tech-restore-confirm"
                  className="mt-1 block w-48 bg-[#0a0f1a] border border-[#1e293b] rounded-lg px-3 py-2 text-sm text-white font-mono" />
              </label>
              <button onClick={doRestore} disabled={!!busy || restoreTyped.trim().toUpperCase() !== 'RESTORE'} data-testid="tech-restore-go"
                className="bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white rounded-lg py-2 px-4 text-sm font-semibold">
                {busy === 'restore-go' ? 'Restoring…' : 'Restore and restart'}
              </button>
            </div>
          )}
          {restoreMsg && <p className={`text-xs mt-2 ${/not|fail|refus/i.test(restoreMsg) ? 'text-red-400' : 'text-green-400'}`}>{restoreMsg}</p>}
        </section>

        {/* A602: going online later — the sales history's upload, how far back, quiet hours */}
        <HistoryUploadPanel />
        </>)}

        {section === 'database' && (<>
        {/* Read-only database console */}
        <section className="bg-[#0d1424] border border-gray-800 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Database (read-only)</h2>
          <p className="text-[11px] text-gray-400 mb-3">
            SELECT only, one statement, 500 rows. Columns holding secrets (PINs, tokens, keys)
            are masked. Every query is written to the tech audit verbatim.
          </p>
          <textarea
            value={querySql}
            onChange={e => setQuerySql(e.target.value)}
            placeholder="SELECT id, status, sync_status FROM shifts ORDER BY opened_at DESC LIMIT 20"
            spellCheck={false}
            className="w-full bg-[#0a0f1c] border border-gray-700 rounded-lg p-2 text-xs font-mono text-gray-200 h-20 resize-y"
          />
          <div className="flex gap-2 mt-2">
            <button
              onClick={runQuery} disabled={!!busy || !querySql.trim()}
              className="flex-1 bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
              Run query
            </button>
          </div>
          {queryErr && <p className="text-xs text-red-400 mt-2">{queryErr}</p>}
          {queryRes && (
            <div className="mt-3">
              <p className="text-[11px] text-gray-400 mb-1">
                {queryRes.rowCount} row{queryRes.rowCount === 1 ? '' : 's'}
                {queryRes.truncated ? ' (showing first 500)' : ''}
                {queryRes.maskedColumns.length > 0 && (
                  <span className="text-amber-400"> · masked: {queryRes.maskedColumns.join(', ')}</span>
                )}
              </p>
              <div className="overflow-auto max-h-72 border border-gray-800 rounded-lg">
                <table className="text-[11px] font-mono w-full">
                  <thead className="bg-[#0a0f1c] sticky top-0">
                    <tr>{queryRes.columns.map(c => (
                      <th key={c} className="text-left text-gray-400 px-2 py-1 whitespace-nowrap">{c}</th>
                    ))}</tr>
                  </thead>
                  <tbody>
                    {queryRes.rows.map((r, i) => (
                      <tr key={i} className="odd:bg-[#0d1424] even:bg-[#0a0f1c]">
                        {r.map((v, j) => (
                          <td key={j} className="px-2 py-1 text-gray-200 whitespace-nowrap">
                            {v === null ? <span className="text-gray-500">null</span> : String(v)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
        </>)}

        {/* Client branding (A302) — the tech-gated feed for the A301 write path */}
        {section === 'branding' && <BrandingEditor />}

        {section === 'reset' && (<>
        {/* Reset this device */}
        <section className="bg-[#0d1424] border border-red-900/40 rounded-xl p-4">
          <h2 className="text-sm font-semibold text-gray-300 mb-1">Reset this device</h2>
          <p className="text-[11px] text-gray-400 mb-3">
            Clears the terminal code, printer settings and all local data, then restarts into setup.
            The catalogue comes back on the next sync. Sales already on the server are not affected.
          </p>

          {!resetInfo ? (
            <button onClick={previewReset} disabled={!!busy}
              className="w-full bg-[#1e293b] hover:bg-[#26344b] disabled:opacity-40 text-gray-200 rounded-lg py-2 text-sm">
              Check what this would delete
            </button>
          ) : (
            <div className="space-y-3">
              <div className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-400">Terminal</span>
                  <span className="text-gray-200 font-mono">{resetInfo.terminalCode ?? '—'} · {resetInfo.deviceRole ?? '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-400">Orders not yet on the server</span>
                  <span className={resetInfo.unsyncedOrders > 0 ? 'text-red-400 font-semibold' : 'text-green-400'}>
                    {resetInfo.unsyncedOrders}
                  </span>
                </div>
                {resetInfo.unsyncedOrders > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-400">Value at risk</span>
                    <span className="text-red-400 font-semibold">
                      {resetInfo.unsyncedValue.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-400">Open shifts</span>
                  <span className={resetInfo.openShifts > 0 ? 'text-amber-400' : 'text-green-400'}>{resetInfo.openShifts}</span>
                </div>
              </div>

              {!resetInfo.safe ? (
                /* Blocked, not warned. A till holding sales the server has never
                   seen must not be wipeable from a button — those takings exist
                   nowhere else, and nobody would discover the loss until the
                   day's totals failed to add up. */
                <div className="border border-red-500/40 bg-red-500/10 rounded-lg p-3">
                  <p className="text-xs text-red-300">
                    {resetInfo.unsyncedOrders > 0
                      ? 'This POS is holding sales the server has never seen. Get it online, let them sync, then check again. Resetting now would destroy them and there is no other copy.'
                      : 'A shift is still open. Close it before resetting, or the day cannot be reconciled.'}
                  </p>
                  <button onClick={previewReset} disabled={!!busy}
                    className="w-full mt-2 bg-[#1e293b] hover:bg-[#26344b] text-gray-200 rounded-lg py-1.5 text-xs">
                    Check again
                  </button>
                </div>
              ) : (
                <div className="border border-red-500/40 bg-red-500/5 rounded-lg p-3 space-y-2">
                  <p className="text-xs text-gray-200">
                    Nothing is at risk. Type <span className="font-mono text-red-300">{resetInfo.terminalCode ?? 'RESET'}</span> to confirm.
                  </p>
                  <input value={resetTyped} onChange={e => setResetTyped(e.target.value)}
                    placeholder={resetInfo.terminalCode ?? 'RESET'}
                    className="w-full bg-[#0b1120] border border-[#1e293b] rounded-lg px-3 py-2 text-gray-200 text-sm font-mono" />
                  <div className="flex gap-2">
                    <button onClick={() => { setResetInfo(null); setResetTyped(''); }}
                      className="flex-1 border border-[#1e293b] text-gray-200 rounded-lg py-2 text-xs hover:bg-[#1e293b]">
                      Cancel
                    </button>
                    <button onClick={doReset}
                      disabled={!!busy || resetTyped.trim().toUpperCase() !== (resetInfo.terminalCode ?? 'RESET').toUpperCase()}
                      className="flex-1 bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white rounded-lg py-2 text-xs font-semibold">
                      Reset and restart
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
        </>)}

        {(busy || msg) && (
          <p className="text-xs text-center text-gray-400">{busy ? `${busy}…` : msg}</p>
        )}

        <p className="text-center text-gray-400 text-[11px]">
          All actions in this session are recorded against {session?.techName} for this branch.
        </p>
      </div>
    </div>
  );
}
