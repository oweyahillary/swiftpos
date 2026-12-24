import { useCallback, useEffect, useState } from 'react';
import { money, qty, dateShort } from '../lib/format';
import Pager, { usePageSize } from './Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4 (the note saved with a write-off stays English: stored text)
import type { Say } from '@zaptill/core/words/define';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_EXPIRY_WORDS } from '@zaptill/core/words/office/catalogue/expiry';

/**
 * Expiry — A413: stock batches and expiry dates. One screen for the owner (Stock › Expiry) and the manager (Manager ›
 * Expiry); the cloud decides what each may do (routes/batches.ts).
 *
 * Owner, 2026-10-06: "Batch and expiry-date tracking for stock". What is left in each batch is worked out, oldest expiry
 * first, from the branch's stock level — so the list is always in step with the stock figures.
 *
 *   List      — batches with stock left: expired first, then expiring within the chosen days, then the rest.
 *   Write off — an expired (or about to) batch goes to the wastage log as "Expired", with the batch named.
 *   Add       — a batch for stock already on the shelf (deliveries record theirs when received).
 *   Fix / close — a wrong date or lot number; a batch entered by mistake comes off the list (the owner).
 */

export interface ExpiryClient {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
  patch?: <T>(path: string, body: unknown) => Promise<T>;
}

interface Row {
  id: string; branch_id: string; branch_name: string | null; kind: 'product' | 'ingredient'; item_id: string; name: string; unit: string | null;
  batch_no: string | null; expiry_date: string | null; received_at: string; quantity_received: number; remaining: number;
  status: 'expired' | 'soon' | 'ok' | 'none'; days_left: number | null; unit_cost: number | null; value: number | null;
  source: string; source_ref: string | null;
}
interface List {
  today: string; soon_days: number; batches: Row[];
  unbatched: Array<{ kind: string; item_id: string; name: string; unit: string | null; branch_id: string; quantity: number }>;
  summary: { expired: number; soon: number; expiredValue: number; soonValue: number };
  can_write_off: boolean; can_close: boolean;
}
interface Item { kind: 'product' | 'ingredient'; id: string; name: string; unit: string | null; by_piece: boolean; stocked: boolean; held: number | null }

const errText = (e: unknown, fallback: string) => (e as { message?: string })?.message || fallback;

export function expiryText(r: Pick<Row, 'status' | 'days_left'>, words: Say<typeof CATALOGUE_EXPIRY_WORDS.en>): string {
  if (r.days_left === null) return words('noExpiryDate');
  if (r.days_left < 0) return words('expiredDaysAgo', { count: -r.days_left });
  if (r.days_left === 0) return words('expiresToday');
  return words('daysLeft', { count: r.days_left });
}

const CHIP: Record<Row['status'], string> = {
  expired: 'bg-red-500/15 text-red-300 border-red-500/30',
  soon:    'bg-amber-500/15 text-amber-300 border-amber-500/30',
  ok:      'bg-gray-800 text-gray-300 border-gray-700',
  none:    'bg-gray-800 text-gray-400 border-gray-700',
};

export default function Expiry({ client, branchId, currency = 'KES', showCosts = true, canEditBatches = true }: {
  client: ExpiryClient;
  /** A506: add a batch / correct its date — POST /api/batches, PATCH /api/batches/:id need inventory.receive or
   *  inventory.adjust (the tab itself is inventory.waste); without them the buttons are not offered. */
  canEditBatches?: boolean;
  /** A490: values are at cost — shown only to someone holding menu.costs or reports.costs (the owner always). */
  showCosts?: boolean;
  /** The branch to show. The owner picks it in the sidebar (none = every branch); a manager is locked to their own. */
  branchId: string | null;
  currency?: string;
}) {
  const w = useWords(CATALOGUE_EXPIRY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [days, setDays] = useState(7);
  const [showOk, setShowOk] = useState(false);
  const [list, setList] = useState<List | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({ soon_days: String(days), ...(branchId ? { branch_id: branchId } : {}) });
      setList(await client.get<List>(`/api/batches?${qs}`));
    } catch (e) { setError(errText(e, w('couldNotLoad'))); }
  }, [days, branchId]);   // eslint-disable-line react-hooks/exhaustive-deps — client is a new object every render
  useEffect(() => { void load(); }, [load]);

  const writeOff = async (r: Row) => {
    const typed = window.prompt([w('writeOffAsk', { item: r.name + (r.batch_no ? w('batchParen', { batch: r.batch_no }) : '') }),
      w('howMuchLeft', { count: qty(r.remaining) + (r.unit ? ` ${r.unit}` : '') })].join('\n\n'), String(r.remaining));
    if (typed === null) return;
    const n = Number(typed);
    if (!(n > 0)) { setError(w('enterWriteOff')); return; }
    setBusy(r.id); setError(''); setNotice('');
    try {
      const out = await client.post<{ ref: string }>('/api/wastage', { branch_id: r.branch_id, reason: 'expired',
        note: r.batch_no ? `Batch ${r.batch_no}${r.expiry_date ? `, expiry ${r.expiry_date}` : ''}` : (r.expiry_date ? `Expiry ${r.expiry_date}` : ''),
        items: [{ kind: r.kind, id: r.item_id, quantity: n, batch_id: r.id }] });
      setNotice(w('writtenOff', { ref: out.ref }));
      await load();
    } catch (e) { setError(errText(e, w('couldNotWriteOff'))); }
    finally { setBusy(''); }
  };

  const fixDate = async (r: Row) => {
    if (!client.patch) return;
    const typed = window.prompt(w('dateAsk', { item: r.name + (r.batch_no ? w('batchParen', { batch: r.batch_no }) : '') }), r.expiry_date ?? '');
    if (typed === null) return;
    setBusy(r.id); setError('');
    try { await client.patch(`/api/batches/${r.id}`, { expiry_date: typed.trim() || null }); await load(); }
    catch (e) { setError(errText(e, w('couldNotDate'))); }
    finally { setBusy(''); }
  };

  const close = async (r: Row) => {
    if (!window.confirm(w('closeAsk', { item: r.name + (r.batch_no ? w('batchSpace', { batch: r.batch_no }) : '') }))) return;
    setBusy(r.id); setError('');
    try { await client.post(`/api/batches/${r.id}/close`, {}); await load(); }
    catch (e) { setError(errText(e, w('couldNotClose'))); }
    finally { setBusy(''); }
  };

  const rows = (list?.batches ?? []).filter((r) => showOk || r.status === 'expired' || r.status === 'soon');
  const s = list?.summary;
  // A475: the batches in pages (25 / 50 / 100, remembered in this browser); the summary cards are over every batch.
  // A new window, "show all" or branch → page 1; a write-off or a date change keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.expiry');
  useEffect(() => { setPage(1); }, [days, showOk, branchId]);
  const paged = paginate(rows, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <div className="space-y-5" data-testid="expiry">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{w('title')}</h1>
          <p className="mt-0.5 text-sm text-gray-400">{w('sub')}</p>
        </div>
        {canEditBatches && <button disabled={!branchId} onClick={() => setAdding(true)} data-testid="add-batch"
          className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">
          {w('addBatch')}
        </button>}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="text-gray-400">{w('expiringWithin')}{' '}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}
            className="ms-1 rounded-xl border border-gray-700 bg-gray-950 px-2 py-1.5 text-gray-200">
            {[3, 7, 14, 30, 60].map((d) => <option key={d} value={d}>{w('nDays', { count: d })}</option>)}
          </select></label>
        <label className="flex items-center gap-2 text-gray-400">
          <input type="checkbox" checked={showOk} onChange={(e) => setShowOk(e.target.checked)} /> {w('showEvery')}
        </label>
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}
      {notice && <p className="text-sm text-action-400">{notice}</p>}
      {!list && !error && <p className="text-sm text-gray-500">{c('loading')}</p>}

      {s && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-4" data-testid="expired-total">
            <div className="text-xs text-gray-500">{w('expiredInStock')}</div>
            <div className="mt-1 text-2xl font-bold text-red-400">{w('nBatches', { count: s.expired })}</div>
            {showCosts && <div className="mt-0.5 text-xs text-gray-500">{w('atCost', { amount: money(s.expiredValue, currency) })}</div>}
          </div>
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-4">
            <div className="text-xs text-gray-500">{w('expiringWithinDays', { count: list?.soon_days ?? days })}</div>
            <div className="mt-1 text-2xl font-bold text-amber-400">{w('nBatches', { count: s.soon })}</div>
            {showCosts && <div className="mt-0.5 text-xs text-gray-500">{w('atCost', { amount: money(s.soonValue, currency) })}</div>}
          </div>
        </div>
      )}

      {list && (
        <div className="overflow-x-auto rounded-xl border border-gray-800">
          <table className="w-full text-sm">
            <thead className="bg-gray-900 text-start text-xs text-gray-500">
              <tr><th className="px-3 py-2">{w('item')}</th><th className="px-3 py-2">{w('batch')}</th><th className="px-3 py-2">{w('expiry')}</th>
                <th className="px-3 py-2 text-end">{w('left')}</th>{showCosts && <th className="px-3 py-2 text-end">{w('value')}</th>}<th className="px-3 py-2" /></tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                  {showOk ? w('noBatches') : w('nothingExpiring', { count: list.soon_days })}
                </td></tr>
              )}
              {paged.items.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 text-gray-200">{r.name}
                    <div className="text-xs text-gray-500">{r.kind === 'ingredient' ? w('ingredient') : w('product')}{!branchId && r.branch_name ? ` · ${r.branch_name}` : ''}</div></td>
                  <td className="px-3 py-2 text-gray-300">{r.batch_no ?? '—'}
                    <div className="text-xs text-gray-500">{w('received', { date: dateShort(r.received_at.slice(0, 10)) })}{r.source_ref ? ` · ${r.source_ref}` : ''}</div></td>
                  <td className="px-3 py-2">
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs ${CHIP[r.status]}`}>{expiryText(r, w)}</span>
                    <div className="mt-0.5 text-xs text-gray-500">{dateShort(r.expiry_date)}</div></td>
                  <td className="whitespace-nowrap px-3 py-2 text-end text-gray-200">{r.remaining === null ? w('beingCounted') : <span dir="ltr">{qty(r.remaining)}{r.unit ? ` ${r.unit}` : ''}</span>}
                    <div className="text-xs text-gray-500">{w('ofN', { count: qty(r.quantity_received) })}</div></td>
                  {showCosts && <td className="px-3 py-2 text-end text-gray-300" dir="ltr">{r.value === null ? '—' : money(r.value, currency)}</td>}
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {list.can_write_off && r.remaining > 0 && (r.status === 'expired' || r.status === 'soon') && (
                      <button disabled={busy === r.id} onClick={() => writeOff(r)} data-testid="write-off"
                        className="rounded-lg px-2 py-1 text-xs text-red-300 hover:bg-gray-800 disabled:opacity-40">{w('writeOff')}</button>)}
                    {client.patch && canEditBatches && <button disabled={busy === r.id} onClick={() => fixDate(r)}
                      className="rounded-lg px-2 py-1 text-xs text-gray-400 hover:bg-gray-800 hover:text-white disabled:opacity-40">{w('date')}</button>}
                    {list.can_close && <button disabled={busy === r.id} onClick={() => close(r)}
                      className="rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-800 hover:text-white disabled:opacity-40">{w('remove')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 0 && (
            <Pager paged={paged} noun="batches" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
          )}
        </div>
      )}

      {list && list.unbatched.length > 0 && showOk && (
        <div className="rounded-xl border border-gray-800 bg-gray-900 p-4 text-xs text-gray-400">
          <div className="mb-1 text-gray-300">{w('unbatched')}</div>
          {list.unbatched.map((u) => <div key={`${u.kind}:${u.item_id}:${u.branch_id}`}>{qty(u.quantity)}{u.unit ? ` ${u.unit}` : ''} × {u.name}</div>)}
        </div>
      )}

      {adding && branchId && (
        <AddBatch client={client} branchId={branchId} onClose={() => setAdding(false)}
          onDone={() => { setAdding(false); void load(); }} />
      )}
    </div>
  );
}

function AddBatch({ client, branchId, onClose, onDone }: { client: ExpiryClient; branchId: string; onClose: () => void; onDone: () => void }) {
  const w = useWords(CATALOGUE_EXPIRY_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [items, setItems] = useState<Item[]>([]);
  const [q, setQ] = useState('');
  const [item, setItem] = useState<Item | null>(null);
  const [amount, setAmount] = useState('');
  const [expiry, setExpiry] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    client.get<Item[]>(`/api/wastage/items?branch_id=${branchId}`)
      .then((all) => setItems(all.filter((i) => i.stocked)))
      .catch((e) => setError(errText(e, w('couldNotLoadItems'))));
  }, [branchId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const needle = q.trim().toLowerCase();
  const matches = needle && !item ? items.filter((i) => i.name.toLowerCase().includes(needle)).slice(0, 8) : [];

  const save = async () => {
    setError('');
    if (!item) { setError(w('chooseItem')); return; }
    if (!(Number(amount) > 0)) { setError(w('enterBatchQty')); return; }
    if (!expiry && !batchNo.trim()) { setError(w('giveDateOrNo')); return; }
    setBusy(true);
    try {
      await client.post('/api/batches', { branch_id: branchId, kind: item.kind, id: item.id, quantity: amount,
        expiry_date: expiry || null, batch_no: batchNo.trim() || null });
      onDone();
    } catch (e) { setError(errText(e, w('couldNotAdd'))); }
    finally { setBusy(false); }
  };

  const unit = item ? (item.by_piece ? w('pieces') : item.unit ?? '') : '';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-gray-800 bg-gray-900 p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-white">{w('addBatch')}</h2>
        <p className="mb-4 mt-0.5 text-xs text-gray-500">{w('addHelp')}</p>
        {item ? (
          <div className="flex items-center justify-between rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200">
            <span>{item.name}<span className="text-xs text-gray-500"> · {item.held === null ? w('beingCounted') : w('nHere', { count: `${item.held ?? 0}${item.unit ? ` ${item.unit}` : ''}` })}</span></span>
            <button onClick={() => setItem(null)} className="text-xs text-gray-400 hover:text-white">{w('change')}</button>
          </div>
        ) : (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={w('findItemIng')} autoFocus
            className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200 focus:border-swift focus:outline-none" />
        )}
        {matches.length > 0 && (
          <div className="mt-1 divide-y divide-gray-800 rounded-xl border border-gray-800">
            {matches.map((m) => (
              <button key={`${m.kind}:${m.id}`} onClick={() => { setItem(m); setQ(''); }}
                className="flex w-full justify-between px-3 py-2 text-start text-sm text-gray-200 hover:bg-gray-800">
                <span>{m.name}{m.kind === 'ingredient' && <span className="text-gray-500">{w('ingredientTag')}</span>}</span>
              </button>
            ))}
          </div>
        )}
        <label className="mt-4 block text-xs text-gray-400">{w('howMuchBatch')}{unit ? ` (${unit})` : ''}<br />
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr"
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200" /></label>
        <label className="mt-3 block text-xs text-gray-400">{w('expiryDate')}<br />
          <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)}
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200" /></label>
        <label className="mt-3 block text-xs text-gray-400">{w('batchLot')}<br />
          <input value={batchNo} onChange={(e) => setBatchNo(e.target.value)} maxLength={60}
            className="mt-1 w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200" /></label>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white">{c('cancel')}</button>
          <button disabled={busy} onClick={save} className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">{busy ? c('saving') : c('add')}</button>
        </div>
      </div>
    </div>
  );
}
