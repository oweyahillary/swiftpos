import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { printDocument } from '../lib/printDocument';
import { money, dateShort } from '../lib/format';
import Pager, { usePageSize } from './Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_SUPPLIER_WORDS } from '@zaptill/core/words/office/daily/supplier';

/**
 * SupplierAccount — A395: one supplier's account (Stock › Suppliers › a supplier). What is owed, the bills, payments and
 * goods sent back, the statement, and deliveries not yet billed. The rules live on the cloud (lib/payables.ts).
 *
 * Owner, 2026-10-04: supplier bills and payables, with returns to supplier ("Yes proceed").
 */

type BillState = 'void' | 'paid' | 'part_paid' | 'overdue' | 'open';
interface Bill {
  id: string; ref: string; invoice_number: string | null; bill_date: string; due_date: string | null; amount: number | string;
  status: string; note: string | null; grn_id: string | null; paid: number; due: number; state: BillState; daysOverdue: number;
  void_reason: string | null; created_by_name: string | null;
}
interface Payment {
  id: string; bill_id: string | null; amount: number | string; method: string; reference: string | null; paid_on: string;
  voided_at: string | null; void_reason?: string | null; created_by_name: string | null;
}
interface Return {
  id: string; ref: string; return_date: string; credit_amount: number | string; reason: string | null; created_by_name: string | null;
  supplier_return_items?: Array<{ name: string; quantity: number | string; unit_cost: number | string | null }>;
}
interface Entry { id: string; date: string; kind: 'bill' | 'payment' | 'return'; ref: string; detail: string; debit: number; credit: number; balance: number }
interface Position { billed: number; paid: number; credits: number; balance: number; overdue: number; dueSoon: number; openBills: number;
  ageing: { current: number; d1_30: number; d31_60: number; d61_90: number; d90plus: number } }
interface Delivery { id: string; grn_number: string; received_date: string; branch_id: string; po_number: string | null; value: number }
interface Account {
  supplier: { id: string; name: string; phone: string | null; email: string | null };
  today: string; position: Position; bills: Bill[]; payments: Payment[]; returns: Return[]; statement: Entry[]; unbilled: Delivery[];
}

// Bill states and method codes stay as recorded; their words are shown.
const STATE: Record<BillState, { word: 'st_open' | 'st_part_paid' | 'st_overdue' | 'st_paid' | 'st_void'; cls: string }> = {
  open:      { word: 'st_open',      cls: 'bg-gray-700 text-gray-200' },
  part_paid: { word: 'st_part_paid', cls: 'bg-amber-500/10 text-amber-400' },
  overdue:   { word: 'st_overdue',   cls: 'bg-red-500/10 text-red-400' },
  paid:      { word: 'st_paid',      cls: 'bg-swift/15 text-swift-text' },
  void:      { word: 'st_void',      cls: 'bg-gray-800 text-gray-500 line-through' },
};
const METHODS = [['mpesa', 'm_mpesa'], ['bank', 'm_bank'], ['cash', 'm_cash'], ['cheque', 'm_cheque'], ['other', 'm_other']] as const;
const methodWord = (m: string) => METHODS.find(([k]) => k === m)?.[1];
const errText = (e: unknown, f: string) => (e as { message?: string })?.message || f;
const input = 'w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-white focus:border-swift focus:outline-none';

/** A518: the owner's `api` or the manager portal's posApi (the signed-in person's own session). */
export interface SupplierClient {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
}

/**
 * A518: `canPay` — bills and payments may be recorded and voided (payables.manage); without it the account is read-only
 * (payables.view: the Accountant's). `canReturn` — goods may be sent back (inventory.receive or payables.manage).
 * Both default to true (the owner's Suppliers page before A518).
 */
export default function SupplierAccount({ supplierId, currency, business, branches, onClose, client = api, canPay = true, canReturn = true }: {
  supplierId: string; currency: string; onClose: () => void;
  business?: { name: string; address?: string | null; phone?: string | null } | null;
  branches: { id: string; name: string }[];
  client?: SupplierClient; canPay?: boolean; canReturn?: boolean;
}) {
  const w = useWords(DAILY_SUPPLIER_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const methodLabel = (m: string) => { const k = methodWord(m); return k ? w(k) : m; };
  const [acc, setAcc] = useState<Account | null>(null);
  const [tab, setTab] = useState<'bills' | 'statement' | 'payments' | 'returns'>('bills');
  const [form, setForm] = useState<null | { kind: 'bill'; grn?: Delivery } | { kind: 'pay'; bill?: Bill } | { kind: 'return' }>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setAcc(await client.get<Account>(`/api/payables/suppliers/${supplierId}`)); setError(''); }
    catch (e) { setError(errText(e, w('couldNotLoad'))); }
  }, [supplierId]);   // eslint-disable-line react-hooks/exhaustive-deps — posApi is a new object every render
  useEffect(() => { void load(); }, [load]);

  // A475: the tab shown in pages (25 / 50 / 100, remembered in this browser) — bills and payments run to 2,000. The
  // printed statement, the cards and the Pay form use every row. Another tab or supplier → page 1; a void or a payment
  // keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.supplierAccount');
  useEffect(() => { setPage(1); }, [tab, supplierId]);
  const billsPaged = paginate(acc?.bills ?? [], page, pageSize);
  const statementPaged = paginate(acc?.statement ?? [], page, pageSize);
  const paymentsPaged = paginate(acc?.payments ?? [], page, pageSize);
  const returnsPaged = paginate(acc?.returns ?? [], page, pageSize);
  const paged = tab === 'bills' ? billsPaged : tab === 'statement' ? statementPaged : tab === 'payments' ? paymentsPaged : returnsPaged;
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  const voidIt = async (what: 'bills' | 'payments', id: string, label: string) => {
    const reason = window.prompt(w('whyVoided', { label }));
    if (!reason?.trim()) return;
    try { await client.post(`/api/payables/${what}/${id}/void`, { reason }); await load(); }
    catch (e) { setError(errText(e, w('couldNotVoid'))); }
  };

  if (!acc) {
    return <div className="space-y-3"><button onClick={onClose} className="text-sm text-gray-400 hover:text-white">{w('backToSuppliers')}</button>
      {error ? <p className="text-sm text-red-400">{error}</p> : <p className="text-sm text-gray-500">{c('loading')}</p>}</div>;
  }
  const p = acc.position;

  const printStatement = () => printDocument({
    docType: 'SUPPLIER STATEMENT', number: acc.supplier.name, dateLabel: dateShort(acc.today), accent: '#475569',
    business: business ?? { name: 'ZapTill' },
    meta: [{ label: 'Supplier', value: acc.supplier.name }, ...(acc.supplier.phone ? [{ label: 'Phone', value: acc.supplier.phone }] : []),
      { label: 'As at', value: dateShort(acc.today) }],
    columns: [{ label: 'Date' }, { label: 'Ref' }, { label: 'Detail' }, { label: 'Billed', align: 'right' }, { label: 'Paid / credit', align: 'right' }, { label: 'Balance', align: 'right' }],
    rows: acc.statement.map((e) => [dateShort(e.date), e.ref, e.detail, e.debit ? money(e.debit, currency) : '', e.credit ? money(e.credit, currency) : '', money(e.balance, currency)]),
    totals: [{ label: 'Owed', value: money(p.balance, currency) }, { label: 'Overdue', value: money(p.overdue, currency) }],
    signatures: ['Prepared by', 'Supplier'],
  });

  return (
    <div className="space-y-5" data-testid="supplier-account">
      <button onClick={onClose} className="text-sm text-gray-400 hover:text-white">{w('backToSuppliers')}</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{acc.supplier.name}</h1>
          <p className="mt-0.5 text-sm text-gray-400">{[acc.supplier.phone, acc.supplier.email].filter(Boolean).join(' · ') || w('noContact')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={printStatement} className="rounded-xl border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:text-white">{w('printStatement')}</button>
          {canReturn && <button onClick={() => setForm({ kind: 'return' })} className="rounded-xl border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:text-white">{w('returnGoods')}</button>}
          {canPay && <button onClick={() => setForm({ kind: 'bill' })} className="rounded-xl border border-gray-700 px-3 py-2 text-sm text-gray-200 hover:text-white">{w('addBill')}</button>}
          {canPay && <button onClick={() => setForm({ kind: 'pay' })} data-testid="record-payment"
            className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950">{w('recordPayment')}</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: w(p.balance < 0 ? 'supplierOwesYou' : 'youOwe'), value: money(Math.abs(p.balance), currency), cls: p.balance > 0 ? 'text-white' : 'text-swift-text' },
          { label: w('overdue'), value: money(p.overdue, currency), cls: p.overdue > 0 ? 'text-red-400' : 'text-gray-400' },
          { label: w('dueIn7'), value: money(p.dueSoon, currency), cls: p.dueSoon > 0 ? 'text-amber-400' : 'text-gray-400' },
          { label: w('openBills'), value: String(p.openBills), cls: 'text-white' },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-gray-800 bg-gray-900 p-3">
            <div className="text-xs text-gray-500">{card.label}</div>
            <div dir="ltr" className={`mt-1 text-start text-lg font-semibold ${card.cls}`}>{card.value}</div>
          </div>
        ))}
      </div>
      {(p.ageing.d1_30 + p.ageing.d31_60 + p.ageing.d61_90 + p.ageing.d90plus) > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-400" data-testid="ageing">
          <span>{w('notYetDue', { amount: money(p.ageing.current, currency) })}</span><span>{w('late1to30', { amount: money(p.ageing.d1_30, currency) })}</span>
          <span>{w('late31to60', { amount: money(p.ageing.d31_60, currency) })}</span><span>{w('late61to90', { amount: money(p.ageing.d61_90, currency) })}</span>
          <span className={p.ageing.d90plus > 0 ? 'text-red-400' : ''}>{w('over90', { amount: money(p.ageing.d90plus, currency) })}</span>
        </div>
      )}

      {acc.unbilled.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4" data-testid="unbilled">
          <div className="text-sm font-semibold text-amber-300">{w('unbilled')}</div>
          <div className="mt-2 divide-y divide-gray-800">
            {acc.unbilled.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="text-gray-200">{d.grn_number}{d.po_number ? ` · ${d.po_number}` : ''} · {dateShort(d.received_date)}</span>
                <span className="flex items-center gap-3">
                  <span className="text-gray-300" dir="ltr">{money(d.value, currency)}</span>
                  {canPay && <button onClick={() => setForm({ kind: 'bill', grn: d })} className="rounded-lg border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:text-white">{w('billIt')}</button>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-1 border-b border-gray-800">
        {([['bills', 'tab_bills'], ['statement', 'tab_statement'], ['payments', 'tab_payments'], ['returns', 'tab_returns']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === k ? 'border-swift text-white' : 'border-transparent text-gray-400 hover:text-white'}`}>{w(l)}</button>
        ))}
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-gray-800">
        <table className="w-full text-sm">
          {tab === 'bills' && <>
            <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500"><tr>
              <th className="px-3 py-2">{w('colBill')}</th><th className="px-3 py-2">{w('colDated')}</th><th className="hidden px-3 py-2 sm:table-cell">{w('colDue')}</th>
              <th className="px-3 py-2 text-end">{w('colAmount')}</th><th className="hidden px-3 py-2 text-end md:table-cell">{w('colPaid')}</th>
              <th className="px-3 py-2 text-end">{w('colOwed')}</th><th className="px-3 py-2" /></tr></thead>
            <tbody className="divide-y divide-gray-800">
              {billsPaged.items.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2"><div className="text-white">{b.ref}</div>
                    <div className="text-xs text-gray-500">{b.invoice_number ? w('invoiceNo', { no: b.invoice_number }) : ''}{b.status === 'void' && b.void_reason ? w('voidedReason', { reason: b.void_reason }) : ''}</div></td>
                  <td className="px-3 py-2 text-gray-400">{dateShort(b.bill_date)}</td>
                  <td className="hidden px-3 py-2 text-gray-400 sm:table-cell">{dateShort(b.due_date)}{b.daysOverdue > 0 ? <div className="text-xs text-red-400">{w('daysLate', { count: b.daysOverdue })}</div> : null}</td>
                  <td dir="ltr" className="px-3 py-2 text-end text-gray-200">{money(b.amount, currency)}</td>
                  <td dir="ltr" className="hidden px-3 py-2 text-end text-gray-400 md:table-cell">{money(b.paid, currency)}</td>
                  <td className="px-3 py-2 text-end"><span className={`rounded-full px-2 py-0.5 text-xs ${STATE[b.state].cls}`}>{b.state === 'paid' || b.state === 'void' ? w(STATE[b.state].word) : <span dir="ltr">{money(b.due, currency)}</span>}</span></td>
                  <td className="whitespace-nowrap px-3 py-2 text-end">
                    {canPay && b.due > 0 && <button onClick={() => setForm({ kind: 'pay', bill: b })} className="rounded-lg px-2 py-1 text-xs text-swift-text hover:bg-gray-800">{w('pay')}</button>}
                    {canPay && b.status !== 'void' && b.paid === 0 && <button onClick={() => voidIt('bills', b.id, b.ref)} className="rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-800 hover:text-red-400">{w('void')}</button>}
                  </td>
                </tr>
              ))}
              {!acc.bills.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-gray-500">{w('noBills')}</td></tr>}
            </tbody>
          </>}
          {tab === 'statement' && <>
            <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500"><tr>
              <th className="px-3 py-2">{w('colDate')}</th><th className="px-3 py-2">{w('colDetail')}</th><th className="px-3 py-2 text-end">{w('colBilled')}</th>
              <th className="px-3 py-2 text-end">{w('colPaidCredit')}</th><th className="px-3 py-2 text-end">{w('colBalance')}</th></tr></thead>
            <tbody className="divide-y divide-gray-800">
              {statementPaged.items.map((e) => (
                <tr key={`${e.kind}-${e.id}`}>
                  <td className="px-3 py-2 text-gray-400">{dateShort(e.date)}</td>
                  <td className="px-3 py-2"><div className="text-white">{e.detail}</div><div className="text-xs text-gray-500">{e.ref}</div></td>
                  <td dir="ltr" className="px-3 py-2 text-end text-gray-200">{e.debit ? money(e.debit, currency) : ''}</td>
                  <td dir="ltr" className="px-3 py-2 text-end text-gray-200">{e.credit ? money(e.credit, currency) : ''}</td>
                  <td dir="ltr" className="px-3 py-2 text-end font-medium text-white">{money(e.balance, currency)}</td>
                </tr>
              ))}
              {!acc.statement.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500">{w('nothingYet')}</td></tr>}
            </tbody>
          </>}
          {tab === 'payments' && <>
            <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500"><tr>
              <th className="px-3 py-2">{w('colPaidOn')}</th><th className="px-3 py-2">{w('colHow')}</th><th className="px-3 py-2">{w('colFor')}</th>
              <th className="px-3 py-2 text-end">{w('colAmount')}</th><th className="px-3 py-2" /></tr></thead>
            <tbody className="divide-y divide-gray-800">
              {paymentsPaged.items.map((x) => (
                <tr key={x.id} className={x.voided_at ? 'opacity-50' : ''}>
                  <td className="px-3 py-2 text-gray-400">{dateShort(x.paid_on)}</td>
                  <td className="px-3 py-2 text-gray-200">{methodLabel(x.method)}{x.reference ? <div className="text-xs text-gray-500">{x.reference}</div> : null}</td>
                  <td className="px-3 py-2 text-gray-400">{x.bill_id ? acc.bills.find((b) => b.id === x.bill_id)?.ref ?? w('aBill') : w('onAccount')}
                    {x.voided_at ? <div className="text-xs text-red-400">{x.void_reason ? w('voidedWith', { reason: x.void_reason }) : w('voided')}</div> : null}</td>
                  <td dir="ltr" className="px-3 py-2 text-end text-gray-200">{money(x.amount, currency)}</td>
                  <td className="px-3 py-2 text-end">{canPay && !x.voided_at && <button onClick={() => voidIt('payments', x.id, w('thisPayment'))} className="rounded-lg px-2 py-1 text-xs text-gray-500 hover:bg-gray-800 hover:text-red-400">{w('void')}</button>}</td>
                </tr>
              ))}
              {!acc.payments.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500">{w('noPayments')}</td></tr>}
            </tbody>
          </>}
          {tab === 'returns' && <>
            <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500"><tr>
              <th className="px-3 py-2">{w('colReturn')}</th><th className="px-3 py-2">{w('colItems')}</th><th className="px-3 py-2 text-end">{w('colCredit')}</th></tr></thead>
            <tbody className="divide-y divide-gray-800">
              {returnsPaged.items.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2"><div className="text-white">{r.ref}</div><div className="text-xs text-gray-500">{dateShort(r.return_date)} · {r.reason}</div></td>
                  <td className="px-3 py-2 text-gray-300">{(r.supplier_return_items ?? []).map((i) => `${Number(i.quantity)} × ${i.name}`).join(', ')}</td>
                  <td dir="ltr" className="px-3 py-2 text-end text-gray-200">{money(r.credit_amount, currency)}</td>
                </tr>
              ))}
              {!acc.returns.length && <tr><td colSpan={3} className="px-3 py-6 text-center text-gray-500">{w('nothingBack')}</td></tr>}
            </tbody>
          </>}
        </table>
        {paged.total > 0 && (
          <Pager paged={paged} noun={w('rowsNoun')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>
      <p className="text-xs text-gray-500">{w('notExpense')}</p>

      {form?.kind === 'bill' && <BillForm client={client} supplierId={supplierId} grn={form.grn} currency={currency} onClose={() => setForm(null)} onDone={() => { setForm(null); void load(); }} />}
      {form?.kind === 'pay' && <PayForm client={client} supplierId={supplierId} bills={acc.bills.filter((b) => b.due > 0)} bill={form.bill} currency={currency}
        onClose={() => setForm(null)} onDone={() => { setForm(null); void load(); }} />}
      {form?.kind === 'return' && <ReturnForm client={client} supplierId={supplierId} branches={branches} currency={currency} onClose={() => setForm(null)} onDone={() => { setForm(null); void load(); }} />}
    </div>
  );
}

// ── Forms ────────────────────────────────────────────────────────────────────

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-gray-800 bg-gray-900 p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4 text-lg font-semibold text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Actions({ busy, label, onClose, onSave, error }: { busy: boolean; label: string; onClose: () => void; onSave: () => void; error: string }) {
  const w = useWords(DAILY_SUPPLIER_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  return (<>
    {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    <div className="mt-5 flex justify-end gap-2">
      <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white">{c('cancel')}</button>
      <button disabled={busy} onClick={onSave} className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">{busy ? w('saving') : label}</button>
    </div>
  </>);
}

const field = (label: string, el: React.ReactNode) => (
  <label className="block"><span className="mb-1 block text-xs font-medium text-gray-400">{label}</span>{el}</label>
);

function BillForm({ client, supplierId, grn, currency, onClose, onDone }: { client: SupplierClient; supplierId: string; grn?: Delivery; currency: string; onClose: () => void; onDone: () => void }) {
  const w = useWords(DAILY_SUPPLIER_WORDS);
  const [f, setF] = useState({ invoice_number: '', amount: grn ? String(grn.value || '') : '', bill_date: new Date().toISOString().slice(0, 10), terms_days: '30', note: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setError('');
    try { await client.post('/api/payables/bills', { supplier_id: supplierId, grn_id: grn?.id, ...f }); onDone(); }
    catch (e) { setError(errText(e, w('couldNotSaveBill'))); } finally { setBusy(false); }
  };
  return (
    <Sheet title={grn ? w('billFor', { grn: grn.grn_number }) : w('addABill')} onClose={onClose}>
      {grn && <p className="mb-3 text-xs text-gray-400">{w('deliveryValue', { amount: money(grn.value, currency) })}</p>}
      <div className="grid grid-cols-2 gap-3">
        {field(w('invoiceNoField'), <input className={input} value={f.invoice_number} onChange={(e) => setF({ ...f, invoice_number: e.target.value })} placeholder={w('invoicePh')} />)}
        {field(w('colAmount'), <input className={input} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.,]/g, '') })} />)}
        {field(w('invoiceDate'), <input type="date" className={input} value={f.bill_date} onChange={(e) => setF({ ...f, bill_date: e.target.value })} />)}
        {field(w('payWithin'), <select className={input} value={f.terms_days} onChange={(e) => setF({ ...f, terms_days: e.target.value })}>
          {['0', '7', '14', '30', '60', '90'].map((v) => <option key={v} value={v}>{v === '0' ? w('onReceipt') : w('nDays', { n: Number(v) })}</option>)}
        </select>)}
      </div>
      <div className="mt-3">{field(w('noteOptional'), <input className={input} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />)}</div>
      <Actions busy={busy} label={w('saveBill')} onClose={onClose} onSave={save} error={error} />
    </Sheet>
  );
}

function PayForm({ client, supplierId, bills, bill, currency, onClose, onDone }: { client: SupplierClient; supplierId: string; bills: Bill[]; bill?: Bill; currency: string; onClose: () => void; onDone: () => void }) {
  // Oldest bill first — the one a supplier expects paid first.
  const w = useWords(DAILY_SUPPLIER_WORDS);
  const ordered = useMemo(() => [...bills].sort((a, b) => (a.due_date || a.bill_date).localeCompare(b.due_date || b.bill_date)), [bills]);
  const first = bill ?? ordered[0];
  const [f, setF] = useState({ bill_id: first?.id ?? '', amount: first ? String(first.due) : '', method: 'mpesa', reference: '', paid_on: new Date().toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const chosen = bills.find((b) => b.id === f.bill_id);
  const save = async () => {
    setBusy(true); setError('');
    try { await client.post('/api/payables/payments', { supplier_id: supplierId, ...f, bill_id: f.bill_id || null }); onDone(); }
    catch (e) { setError(errText(e, w('couldNotRecordPay'))); } finally { setBusy(false); }
  };
  return (
    <Sheet title={w('recordAPayment')} onClose={onClose}>
      <div className="space-y-3">
        {field(w('colFor'), <select className={input} value={f.bill_id} onChange={(e) => {
          const b = bills.find((x) => x.id === e.target.value);
          setF({ ...f, bill_id: e.target.value, amount: b ? String(b.due) : f.amount });
        }}>
          {ordered.map((b) => <option key={b.id} value={b.id}>{w('billOwes', { bill: `${b.ref}${b.invoice_number ? ` (${b.invoice_number})` : ''}`, amount: money(b.due, currency) })}</option>)}
          <option value="">{w('onAccountNone')}</option>
        </select>)}
        <div className="grid grid-cols-2 gap-3">
          {field(w('colAmount'), <input className={input} inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.,]/g, '') })} />)}
          {field(w('colPaidOn'), <input type="date" className={input} value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} />)}
          {field(w('colHow'), <select className={input} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
            {METHODS.map(([k, l]) => <option key={k} value={k}>{w(l)}</option>)}</select>)}
          {field(w('reference'), <input className={input} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder={w('referencePh')} />)}
        </div>
        {chosen && Number(f.amount) > chosen.due && <p className="text-xs text-amber-400">{w('moreThanBill', { amount: money(chosen.due, currency) })}</p>}
      </div>
      <Actions busy={busy} label={w('recordPayment')} onClose={onClose} onSave={save} error={error} />
    </Sheet>
  );
}

interface Pick { kind: 'product' | 'ingredient'; id: string; name: string; held: number | null; cost: number | null; unit: string | null }

function ReturnForm({ client, supplierId, branches, currency, onClose, onDone }: { client: SupplierClient; supplierId: string; branches: { id: string; name: string }[]; currency: string; onClose: () => void; onDone: () => void }) {
  const w = useWords(DAILY_SUPPLIER_WORDS);
  const [branchId, setBranchId] = useState(branches[0]?.id ?? '');
  const [items, setItems] = useState<Pick[]>([]);
  const [lines, setLines] = useState<Array<Pick & { qty: string; costTyped: string }>>([]);
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    if (!branchId) return;
    Promise.all([
      client.get<any[]>(`/api/inventory?branch_id=${branchId}`).catch(() => []),
      client.get<any[]>(`/api/stock/ingredients?status=active&branch_id=${branchId}`).catch(() => []),
    ]).then(([inv, ing]) => setItems([
      ...(inv ?? []).filter((r) => r.products?.track_stock).map((r) => ({ kind: 'product' as const, id: r.product_id, name: r.products?.name ?? w('item'),
        held: r.quantity === null ? null : Number(r.quantity), cost: null, unit: null })),
      ...(ing ?? []).map((g) => ({ kind: 'ingredient' as const, id: g.id, name: g.name, held: g.current_stock === null ? null : Number(g.current_stock),
        cost: g.unit_cost === null || g.unit_cost === undefined ? null : Number(g.unit_cost), unit: g.unit ?? null })),
    ]));
  }, [branchId]);   // eslint-disable-line react-hooks/exhaustive-deps — client is a new object every render; w only names a missing item
  const q = search.trim().toLowerCase();
  const matches = q ? items.filter((i) => i.name.toLowerCase().includes(q) && !lines.some((l) => l.id === i.id)).slice(0, 8) : [];
  const credit = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.costTyped || l.cost) || 0), 0);
  const save = async () => {
    setBusy(true); setError('');
    try {
      await client.post('/api/payables/returns', { supplier_id: supplierId, branch_id: branchId, reason,
        items: lines.map((l) => ({ kind: l.kind, id: l.id, quantity: l.qty, unit_cost: l.costTyped === '' ? undefined : l.costTyped })) });
      onDone();
    } catch (e) { setError(errText(e, w('couldNotRecordReturn'))); } finally { setBusy(false); }
  };
  return (
    <Sheet title={w('returnTitle')} onClose={onClose}>
      <div className="space-y-3">
        {branches.length > 1 && field(w('fromBranch'), <select className={input} value={branchId} onChange={(e) => { setBranchId(e.target.value); setLines([]); }}>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>)}
        <div className="relative">
          {field(w('addItem'), <input className={input} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={w('searchPh')} />)}
          {matches.length > 0 && (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-gray-700 bg-gray-950">
              {matches.map((m) => (
                <button key={m.id} onClick={() => { setLines([...lines, { ...m, qty: '', costTyped: '' }]); setSearch(''); }}
                  className="flex w-full justify-between px-3 py-2 text-start text-sm text-gray-200 hover:bg-gray-800">
                  <span>{m.name}<span className="ms-1 text-xs text-gray-500">{m.kind === 'ingredient' ? w('ingredient') : ''}</span></span>
                  <span className="text-xs text-gray-500">{m.held === null ? w('beingCounted') : w('heldHere', { qty: `${m.held}${m.unit ? ` ${m.unit}` : ''}` })}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {lines.map((l, i) => (
          <div key={l.id} className="grid grid-cols-[1fr_80px_100px_24px] items-center gap-2 text-sm">
            <span className="truncate text-gray-200">{l.name}</span>
            <input className={input} inputMode="decimal" placeholder={w('qty')} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, qty: e.target.value.replace(/[^\d.]/g, '') } : x))} />
            <input className={input} inputMode="decimal" placeholder={l.cost !== null ? w('costN', { cost: l.cost }) : w('unitCost')} value={l.costTyped} onChange={(e) => setLines(lines.map((x, j) => j === i ? { ...x, costTyped: e.target.value.replace(/[^\d.]/g, '') } : x))} />
            <button aria-label={w('remove', { name: l.name })} onClick={() => setLines(lines.filter((_, j) => j !== i))} className="text-gray-500 hover:text-red-400">✕</button>
          </div>
        ))}
        {field(w('whyBack'), <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={w('whyBackPh')} />)}
        <p className="text-xs text-gray-400">{(() => { const [a, b] = w('stockLeaves', { amount: '\u0000' }).split('\u0000'); return <>{a}<span className="text-white" dir="ltr">{money(Math.round(credit * 100) / 100, currency)}</span>{b}</>; })()}</p>
      </div>
      <Actions busy={busy} label={w('sendBack')} onClose={onClose} onSave={save} error={error} />
    </Sheet>
  );
}
