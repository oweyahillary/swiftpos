/**
 * ApprovalsPage — A448: changes made on a till that clash with the cloud, for the owner to decide.
 *
 * Owner, 2026-10-12: "if they are the same keep them, if not notify the owner requesting approval". A till saves a
 * manager's change first (a print station, a category, a product) and sends it later; when someone changed the same thing
 * differently meanwhile (on the web, another till), it waits here — with the till's value next to the cloud's. Approve =
 * the till's is applied everywhere; Keep the cloud's = the till takes the cloud's on its next sync.
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { dateTime } from '../lib/format';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_APPROVALS_WORDS } from '@zaptill/core/words/office/people/approvals';
import type { WordOf } from '@zaptill/core/words/define';

type ApprovalsWord = WordOf<typeof PEOPLE_APPROVALS_WORDS>;

interface Change {
  id: string; entity: string; op: string; summary: string; proposed: Record<string, unknown> | null; cloud_value: Record<string, unknown> | null;
  made_by_name: string | null; made_at: string | null; received_at: string; message: string | null;
}

const show = (v: unknown, yes: string, no: string) => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? yes : no) : String(v));
/** The stored field name → its word (the field names stay as the cloud sends them). */
const FIELD: Record<string, ApprovalsWord> = { name: 'fName', base_price: 'fPrice', kind: 'fPrints', active: 'fOn', status: 'fStatus', category_id: 'fCategory',
  description: 'fDescription', show_days: 'fDays', barcode: 'fBarcode', plu_code: 'fPlu', is_kitchen: 'fKitchen', track_stock: 'fTrackStock',
  color: 'fColour', icon: 'fIcon', sort_order: 'fOrder', cost_price: 'fCost' };

export default function ApprovalsPage() {
  usePageLanguage();
  const w = useWords(PEOPLE_APPROVALS_WORDS);
  const c0 = useWords(OFFICE_COMMON_WORDS);
  const [rows, setRows] = useState<Change[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState('');

  const load = () => {
    setLoading(true); setError('');
    api.get<Change[]>('/api/changes?status=awaiting').then((r) => setRows(Array.isArray(r) ? r : []))
      .catch((e) => setError(e?.message ?? w('couldNotLoad'))).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const decide = async (c: Change, approve: boolean) => {
    setBusy(c.id); setError(''); setDone('');
    try {
      await api.post(`/api/changes/${c.id}/decide`, { approve });
      setDone(approve ? w('appliedEverywhere', { summary: c.summary }) : w('cloudKept', { summary: c.summary }));
      load();
    } catch (e: any) { setError(e?.message ?? w('couldNotDecide')); }
    finally { setBusy(null); }
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold text-white">{w('title')}</h1>
        <p className="text-sm text-gray-400 mt-1">{w('intro')}</p>
      </div>
      {error && <div className="text-sm text-red-300 bg-red-950/40 border border-red-800 rounded-lg px-3 py-2">{error}</div>}
      {done && <div className="text-sm text-gray-200 bg-gray-900 border border-gray-800 rounded-lg px-3 py-2">{done}</div>}
      {loading && <p className="text-sm text-gray-400">{c0('loading')}</p>}
      {!loading && !rows.length && !error && <p className="text-sm text-gray-400 py-10 text-center">{w('nothingWaits')}</p>}
      {rows.map((c) => {
        const fields = Object.keys(c.proposed ?? {}).filter((k) => k !== 'pin_set');
        return (
          <div key={c.id} data-testid="approval-row" className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-white font-medium">{c.summary}</p>
                <p className="text-xs text-gray-400 mt-0.5">{w('onPosBy', { name: c.made_by_name ?? w('aManager') })}{c.made_at ? <>, <span dir="ltr">{dateTime(c.made_at)}</span></> : ''}</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-gray-400"><th className="text-start font-medium py-1">{w('field')}</th><th className="text-start font-medium py-1">{w('thePos')}</th><th className="text-start font-medium py-1">{w('cloudNow')}</th></tr></thead>
                <tbody className="divide-y divide-gray-800">
                  {fields.map((k) => (
                    <tr key={k}>
                      <td className="py-1.5 text-gray-400">{FIELD[k] ? w(FIELD[k]) : k}</td>
                      <td className="py-1.5 text-white">{show(c.proposed?.[k], w('yes'), w('no'))}</td>
                      <td className="py-1.5 text-gray-300">{show(c.cloud_value?.[k], w('yes'), w('no'))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-2">
              <button data-testid="approve" disabled={busy === c.id} onClick={() => void decide(c, true)}
                className="px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg disabled:opacity-50">{w('takePos')}</button>
              <button disabled={busy === c.id} onClick={() => void decide(c, false)}
                className="px-4 py-2 rounded-lg border border-gray-700 text-gray-200 text-sm hover:border-gray-500 disabled:opacity-50">{w('keepCloud')}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
