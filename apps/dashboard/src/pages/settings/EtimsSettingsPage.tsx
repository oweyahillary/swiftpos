/**
 * EtimsSettingsPage — KRA eTIMS configuration & fiscalisation health.
 *
 * Lets an owner: toggle eTIMS on/off, choose sandbox/production + VSCU/OSCU,
 * enter the branch ID / device serial, register the control unit with KRA,
 * see pending/failed/signed counts, browse recent fiscal records, and trigger
 * a manual retry. Transmission itself happens server-side.
 */

import { useState, useEffect, useCallback, Fragment } from 'react';
import { api } from '../../lib/api';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';
import { useBranch } from '../../context/BranchContext';
import BulkItemCodeModal from './BulkItemCodeModal';
import { dateTime } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_ETIMS_WORDS } from '@zaptill/core/words/office/setup/etims';

interface EtimsConfig {
  branch_id: string;
  environment: 'sandbox' | 'production';
  mode: 'vscu' | 'oscu';
  bhf_id: string | null;
  device_serial: string | null;
  sdc_id: string | null;
  status: 'pending' | 'registered' | 'disabled';
  registered_at: string | null;
}
interface ConfigResponse {
  enabled: boolean;
  taxPin: string | null;
  onboarded: boolean;
  config: EtimsConfig | null;
}
interface StatusResponse {
  config: Partial<EtimsConfig> | null;
  counts: Record<string, number>;
}
interface InvoiceRow {
  id: string;
  order_id: string;
  invoice_type: 'sale' | 'credit';
  status: 'pending' | 'sent' | 'signed' | 'failed' | 'skipped';
  invoice_no: number | null;
  kra_receipt_no: string | null;
  error: string | null;
  created_at: string;
  signed_at: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  signed:  'text-green-400',
  pending: 'text-yellow-400',
  sent:    'text-blue-400',
  failed:  'text-red-400',
  skipped: 'text-gray-500',
};

export default function EtimsSettingsPage() {
  usePageLanguage();
  const w = useWords(SETUP_ETIMS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A record's status and type are the cloud's values; their words by key (an unknown one shows as it came).
  const statusWord = (s: string) => (['signed', 'pending', 'sent', 'failed', 'skipped'].includes(s) ? w(`status_${s as 'signed'}`) : s);
  const typeWord = (t: string) => (t === 'sale' || t === 'credit' ? w(`type_${t}`) : t);
  const { activeBranch } = useBranch();
  const branchId = activeBranch?.id;

  const [enabled, setEnabled] = useState(false);
  const [taxPin, setTaxPin] = useState<string | null>(null);
  const [environment, setEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [mode, setMode] = useState<'vscu' | 'oscu'>('vscu');
  const [bhfId, setBhfId] = useState('');
  const [deviceSerial, setDeviceSerial] = useState('');
  const [status, setStatus] = useState<EtimsConfig['status']>('pending');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const more = useRowMore();
  const [page, setPage] = useState(1);   // A475
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.etimsLog');

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      const cfg = await api.get<ConfigResponse>(`/api/etims/config?branch_id=${branchId}`);
      setEnabled(cfg.enabled);
      setTaxPin(cfg.taxPin);
      if (cfg.config) {
        setEnvironment(cfg.config.environment);
        setMode(cfg.config.mode);
        setBhfId(cfg.config.bhf_id ?? '');
        setDeviceSerial(cfg.config.device_serial ?? '');
        setStatus(cfg.config.status);
      }
      const st = await api.get<StatusResponse>(`/api/etims/status?branch_id=${branchId}`);
      setCounts(st.counts ?? {});
      const inv = await api.get<InvoiceRow[]>(`/api/etims/invoices?branch_id=${branchId}`);
      setInvoices(inv ?? []);
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('failedLoad') });
    } finally {
      setLoading(false);
    }
  }, [branchId]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!branchId) return;
    setSaving(true); setMsg(null);
    try {
      await api.put('/api/etims/config', {
        branch_id: branchId, enabled, environment, mode,
        bhf_id: bhfId.trim() || null, device_serial: deviceSerial.trim() || null,
      });
      setMsg({ kind: 'ok', text: w('settingsSaved') });
      await load();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('saveFailed') });
    } finally { setSaving(false); }
  };

  const register = async () => {
    if (!branchId) return;
    setRegistering(true); setMsg(null);
    try {
      await api.post(`/api/etims/branches/${branchId}/register`, { bhf_id: bhfId.trim(), device_serial: deviceSerial.trim() });
      setMsg({ kind: 'ok', text: w('branchRegistered') });
      await load();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('registrationFailed') });
    } finally { setRegistering(false); }
  };

  const retry = async () => {
    setRetrying(true); setMsg(null);
    try {
      const r = await api.post<{ retried: number }>('/api/etims/retry', {});
      setMsg({ kind: 'ok', text: w('reprocessed', { count: r.retried }) });
      await load();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('retryFailed') });
    } finally { setRetrying(false); }
  };

  // A475: the fiscal records (the last 200) in pages (25 / 50 / 100, remembered in this browser); the counts above are
  // the cloud's. Another branch → page 1; a retry keeps the page (clamped).
  useEffect(() => { setPage(1); }, [branchId]);
  const paged = paginate(invoices, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  if (!branchId) return <div className="p-4 sm:p-6 text-gray-400">{w('selectBranch')}</div>;

  return (
    <div className="p-4 sm:p-6 max-w-2xl">
      <h1 className="text-xl font-bold text-white mb-1">KRA eTIMS</h1>
      <p className="text-sm text-gray-400 mb-6">{w('forBranch', { branch: activeBranch?.name ?? '' })}</p>

      {msg && (
        <div className={`mb-4 px-4 py-2.5 rounded-lg text-sm ${msg.kind === 'ok' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
          {msg.text}
        </div>
      )}

      {loading ? (
        <p className="text-gray-500">{c('loading')}</p>
      ) : (
        <>
          {/* Enable + PIN */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white font-medium">{w('enable')}</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {w('businessPin')} {taxPin ? <span dir="ltr">{taxPin}</span> : <span className="text-yellow-500">{w('pinNotSet')}</span>}
                </p>
              </div>
              <button
                onClick={() => setEnabled(v => !v)}
                className={`w-12 h-6 rounded-full relative transition-colors ${enabled ? 'bg-swift-strong' : 'bg-gray-700'}`}
              >
                <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-all ${enabled ? 'start-6' : 'start-0.5'}`} />
              </button>
            </div>
          </div>

          {/* Config */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('environment')}</label>
              <select value={environment} onChange={e => setEnvironment(e.target.value as any)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white">
                <option value="sandbox">{w('sandbox')}</option>
                <option value="production">{w('production')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('mode')}</label>
              <select value={mode} onChange={e => setMode(e.target.value as any)}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white">
                <option value="vscu">{w('vscu')}</option>
                <option value="oscu">{w('oscu')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('branchId')}</label>
              <input value={bhfId} onChange={e => setBhfId(e.target.value)} placeholder="00"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600" />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('deviceSerial')}</label>
              <input value={deviceSerial} onChange={e => setDeviceSerial(e.target.value)} placeholder={w('fromKra')}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600" />
            </div>
          </div>

          <div className="flex items-center gap-3 mb-6">
            <button onClick={save} disabled={saving}
              className="px-4 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {saving ? c('saving') : w('saveSettings')}
            </button>
            <button onClick={register} disabled={registering}
              className="px-4 py-2.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {registering ? w('registering') : w('registerUnit')}
            </button>
            <span className={`text-sm ${status === 'registered' ? 'text-green-400' : 'text-gray-500'}`}>
              {status === 'registered' ? w('registered') : w('notRegistered')}
            </span>
            <button onClick={() => setShowBulk(true)}
              className="ms-auto px-4 py-2.5 bg-gray-800 hover:bg-gray-700 text-white rounded-lg text-sm font-medium">
              {w('bulkCodes')}
            </button>
          </div>

          {/* Health */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 mb-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-white font-medium">{w('health')}</p>
              <button onClick={retry} disabled={retrying}
                className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-white rounded-lg text-xs">
                {retrying ? w('retrying') : w('retryPending')}
              </button>
            </div>
            <div className="flex gap-4 text-sm">
              {['signed', 'pending', 'sent', 'failed', 'skipped'].map(s => (
                <div key={s}>
                  <span className={`font-bold ${STATUS_COLORS[s]}`}>{counts[s] ?? 0}</span>
                  <span className="text-gray-500 ms-1">{statusWord(s)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Recent invoices */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
            <p className="text-white font-medium mb-3">{w('recent')}</p>
            {invoices.length === 0 ? (
              <p className="text-gray-500 text-sm">{w('noRecords')}</p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead>
                  <tr className="text-gray-500 text-start text-xs">
                    <th className="pb-2">{w('no')}</th><th className={`pb-2 ${DESK}`}>{c('type')}</th><th className="pb-2">{c('status')}</th>
                    <th className={`pb-2 ${DESK}`}>{w('kraReceipt')}</th><th className={`pb-2 ${DESK}`}>{w('when')}</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.items.map(r => (
                    <Fragment key={r.id}>
                    <tr className="border-t border-gray-800">
                      <td className="py-2 text-gray-300">{r.invoice_no ?? '—'}
                        <ViewMore open={more.isOpen(String(r.id))} onClick={() => more.toggle(String(r.id))} />
                      </td>
                      <td className={`py-2 text-gray-400 ${DESK}`}>{typeWord(r.invoice_type)}</td>
                      <td className={`py-2 ${STATUS_COLORS[r.status]}`}>{statusWord(r.status)}</td>
                      <td className={`py-2 text-gray-300 ${DESK}`}>{r.kra_receipt_no ?? (r.error ? <span className="text-red-400" title={r.error}>{w('error')}</span> : '—')}</td>
                      <td className={`py-2 text-gray-500 ${DESK}`} dir="ltr">{dateTime(r.created_at)}</td>
                    </tr>
                    <MoreRow open={more.isOpen(String(r.id))} colSpan={2} items={[
                      [c('type'), <span>{typeWord(r.invoice_type)}</span>],
                      [w('kraReceipt'), r.kra_receipt_no ?? (r.error ? <span className="text-red-400" title={r.error}>{w('error')}</span> : '—')],
                      [w('when'), dateTime(r.created_at)],
                    ]} />
                    </Fragment>
                  ))}
                </tbody>
              </table></div>
            )}
            {invoices.length > 0 && (
              <Pager paged={paged} noun={w('records')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
            )}
          </div>
        </>
      )}

      {showBulk && <BulkItemCodeModal onClose={() => setShowBulk(false)} />}
    </div>
  );
}
