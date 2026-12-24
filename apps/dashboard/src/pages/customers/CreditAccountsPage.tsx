/**
 * CreditAccountsPage — manage customer credit ("on account") balances.
 *  - List customers with a limit or an outstanding balance (debtors first)
 *  - Open one to view its ledger, set the credit limit, record a repayment,
 *    or post a manual adjustment.
 *  - A567: "+ Give credit" — an existing customer gets their FIRST limit here (the list only shows limits and balances).
 */

import { useState, useEffect, useCallback, Fragment } from 'react';
import { api } from '../../lib/api';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';
import { money, dateShort } from '../../lib/format';
import { useBusiness } from '../../context/BusinessContext';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import CreditSalesToConfirm, { LedgerNote } from '../../components/CreditSalesToConfirm';   // A545
import { usePermissions } from '../../context/PermissionsContext';   // A545
import GiveCreditPicker from '../../components/GiveCreditPicker';   // A567
import { useSetsLimits } from '../../hooks/useSetsLimits';   // A585, A587
import { CreditSettingsPanel, CreditBranchPanel, useCreditSettings, type BranchCreditRow } from '../../components/CreditBranchPanels';   // A595 D4
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_CREDIT_WORDS } from '@zaptill/core/words/office/people/credit';
import { sayLimitLine } from '@zaptill/core/words/office/people/creditSay';
import type { WordOf } from '@zaptill/core/words/define';

/** A ledger line's stored type → its word (the type stays as stored). */
const LEDGER_TYPE: Record<LedgerRow['type'], WordOf<typeof PEOPLE_CREDIT_WORDS>> = { charge: 'typeCharge', payment: 'typePayment', adjustment: 'typeAdjustment' };

interface CreditCustomer {
  id: string; name: string; phone: string | null; email: string | null;
  credit_limit: number; credit_balance: number; available_credit: number; status: string;
}
interface LedgerRow {
  id: string; type: 'charge' | 'payment' | 'adjustment';
  amount: number; balance_after: number; method: string | null;
  reference: string | null; notes: string | null; order_id: string | null; created_at: string;
  /** A545: a sale on account's manager confirmation (a disputed one stays on the balance). */
  confirm_state?: 'awaiting' | 'confirmed' | 'disputed'; dispute_reason?: string | null;
}


export default function CreditAccountsPage() {
  usePageLanguage();
  const w = useWords(PEOPLE_CREDIT_WORDS);
  const cw = useWords(OFFICE_COMMON_WORDS);
  const currency = useBusiness().business?.currency ?? 'KES';
  const perms = usePermissions();
  const mayCredit = perms.can('customers.credit');   // A545: confirm / dispute sales on account
  // A595: recording a repayment and adjusting / writing off a balance are their own parts of customers.credit.
  const mayRepay = perms.can('customers.credit_payment'), mayAdjust = perms.can('customers.credit_adjust');
  const { setsLimits, line: limitLine } = useSetsLimits();
  const limitWords = sayLimitLine(limitLine, w);   // the line in the page's language   // A585: the owner; A587: a partner at one of their branches
  const [rows, setRows] = useState<CreditCustomer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CreditCustomer | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [giving, setGiving] = useState(false);   // A567
  // A595 D4: the owner's ceiling, partners' switch and branch switches; the customer's owed / limit per branch and the lock.
  const { settings: creditSettings, reload: reloadCreditSettings } = useCreditSettings();
  const [branchRows, setBranchRows] = useState<BranchCreditRow[]>([]);
  const [locked, setLocked] = useState(false);

  // form state for the detail drawer
  const [limit, setLimit] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payRef, setPayRef] = useState('');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNotes, setAdjNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const moreCust = useRowMore();
  const moreLedger = useRowMore();
  // A475: the customers (up to 200) and a statement (up to 100 lines) in pages; the total owed stays over every row.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.creditAccounts');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = usePageSize('swiftpos.pageSize.creditStatement');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<CreditCustomer[]>(`/api/credit/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`);
      setRows(data ?? []);
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('failedToLoad') });
    } finally { setLoading(false); }
  }, [search]);

  useEffect(() => { loadList(); }, [loadList]);

  const openCustomer = async (c: CreditCustomer) => {
    setSelected(c); setLimit(String(c.credit_limit)); setMsg(null);
    setPayAmount(''); setPayRef(''); setAdjAmount(''); setAdjNotes('');
    try {
      const { customer, ledger, branches } = await api.get<{ customer: CreditCustomer & { credit_limit_locked?: boolean }; ledger: LedgerRow[]; branches?: BranchCreditRow[] }>(`/api/credit/customer/${c.id}`);
      setSelected(customer); setLimit(String(customer.credit_limit)); setLedger(ledger ?? []);
      setBranchRows(branches ?? []); setLocked(customer.credit_limit_locked === true);   // A595 D4
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message ?? w('failedToLoadAccount') });
    }
  };

  const refreshSelected = async () => {
    if (!selected) return;
    const { customer, ledger, branches } = await api.get<{ customer: CreditCustomer & { credit_limit_locked?: boolean }; ledger: LedgerRow[]; branches?: BranchCreditRow[] }>(`/api/credit/customer/${selected.id}`);
    setSelected(customer); setLimit(String(customer.credit_limit)); setLedger(ledger ?? []);
    setBranchRows(branches ?? []); setLocked(customer.credit_limit_locked === true);   // A595 D4
    await loadList();
  };

  const saveLimit = async () => {
    if (!selected) return;
    setBusy(true); setMsg(null);
    try {
      await api.patch(`/api/credit/customer/${selected.id}/limit`, { credit_limit: Number(limit) || 0 });
      setMsg({ kind: 'ok', text: w('limitUpdated') });
      await refreshSelected();
    } catch (e: any) { setMsg({ kind: 'err', text: e?.message ?? w('failed') }); }
    finally { setBusy(false); }
  };

  const recordPayment = async () => {
    if (!selected) return;
    const amt = Number(payAmount);
    if (!(amt > 0)) { setMsg({ kind: 'err', text: w('enterPositive') }); return; }
    setBusy(true); setMsg(null);
    try {
      await api.post(`/api/credit/customer/${selected.id}/payment`, { amount: amt, method: payMethod, reference: payRef.trim() || null });
      setMsg({ kind: 'ok', text: w('paymentRecorded') });
      setPayAmount(''); setPayRef('');
      await refreshSelected();
    } catch (e: any) { setMsg({ kind: 'err', text: e?.message ?? w('failed') }); }
    finally { setBusy(false); }
  };

  const postAdjustment = async () => {
    if (!selected) return;
    const amt = Number(adjAmount);
    if (!amt) { setMsg({ kind: 'err', text: w('enterNonZero') }); return; }
    if (!adjNotes.trim()) { setMsg({ kind: 'err', text: w('reasonRequired') }); return; }
    setBusy(true); setMsg(null);
    try {
      await api.post(`/api/credit/customer/${selected.id}/adjustment`, { amount: amt, notes: adjNotes.trim() });
      setMsg({ kind: 'ok', text: w('adjustmentPosted') });
      setAdjAmount(''); setAdjNotes('');
      await refreshSelected();
    } catch (e: any) { setMsg({ kind: 'err', text: e?.message ?? w('failed') }); }
    finally { setBusy(false); }
  };

  const totalOwed = rows.reduce((s, r) => s + Number(r.credit_balance), 0);
  // A475: a new search → page 1; a payment or limit change keeps the page (clamped). Another customer → statement page 1.
  useEffect(() => { setPage(1); }, [search]);
  const paged = paginate(rows, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);
  useEffect(() => { setLedgerPage(1); }, [selected?.id]);
  const ledgerPaged = paginate(ledger, ledgerPage, ledgerPageSize);
  useEffect(() => { if (ledgerPaged.page !== ledgerPage) setLedgerPage(ledgerPaged.page); }, [ledgerPaged.page, ledgerPage]);

  return (
    <div className="p-4 sm:p-6">
      {/* A595 D4: the owner's maximum, partners' switch and the branches that sell on account */}
      <CreditSettingsPanel settings={creditSettings} reload={reloadCreditSettings} partner={perms.isPartner} currency={currency} />
      <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
        <h1 className="text-xl font-bold text-white">{w('title')}</h1>
        <div className="flex items-center gap-3">
          <div className="text-sm text-gray-400">{w('totalOutstanding')} <span className="text-white font-semibold" dir="ltr">{money(totalOwed, currency)}</span></div>
          {setsLimits && (
            <button onClick={() => { setGiving(true); setMsg(null); }} data-testid="give-credit"
              className="px-3 py-2 bg-swift-strong hover:bg-swift-deep text-white rounded-lg text-sm">{w('giveCreditBtn')}</button>
          )}
        </div>
      </div>
      <p className="text-sm text-gray-400 mb-5">{w('intro')}</p>
      {/* A545: every sale on account confirmed or disputed by a manager — the owner sees every branch. */}
      <CreditSalesToConfirm client={api} currency={currency} canDecide={mayCredit} showBranch onChanged={loadList} />

      <input
        value={search} onChange={e => setSearch(e.target.value)} placeholder={w('searchByName')}
        className="w-full max-w-sm bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 mb-4"
      />

      {msg && !selected && (
        <div className={`mb-4 px-4 py-2.5 rounded-lg text-sm ${msg.kind === 'ok' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>{msg.text}</div>
      )}

      {loading ? <p className="text-gray-500">{cw('loading')}</p> : rows.length === 0 ? (
        <p className="text-gray-500">{w('noneYet')} {setsLimits ? w('useGiveCredit') : limitWords}</p>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 text-start text-xs border-b border-gray-800">
                <th className="p-3">{w('customer')}</th><th className={`p-3 ${DESK}`}>{cw('phone')}</th>
                <th className={`p-3 text-end ${DESK}`}>{w('limit')}</th><th className="p-3 text-end">{w('owed')}</th>
                <th className={`p-3 text-end ${DESK}`}>{w('available')}</th><th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map(c => (
                <Fragment key={c.id}>
                <tr className="border-b border-gray-800 hover:bg-gray-800/50">
                  <td className="p-3 text-white">{c.name}
                    <ViewMore open={moreCust.isOpen(c.id)} onClick={() => moreCust.toggle(c.id)} />
                  </td>
                  <td className={`p-3 text-gray-400 ${DESK}`} dir="ltr">{c.phone ?? '—'}</td>
                  <td className={`p-3 text-end text-gray-300 ${DESK}`}><span dir="ltr">{money(c.credit_limit, currency)}</span></td>
                  <td className={`p-3 text-end font-medium ${Number(c.credit_balance) > 0 ? 'text-yellow-400' : 'text-gray-500'}`}><span dir="ltr">{money(c.credit_balance, currency)}</span></td>
                  <td className={`p-3 text-end text-gray-300 ${DESK}`}><span dir="ltr">{money(c.available_credit, currency)}</span></td>
                  <td className="p-3 text-end">
                    <button onClick={() => openCustomer(c)} className="text-swift-text hover:text-swift-text-hover text-xs">{w('manage')} <span className="inline-block rtl:rotate-180">→</span></button>
                  </td>
                </tr>
                <MoreRow open={moreCust.isOpen(c.id)} colSpan={3} items={[
                  [cw('phone'), c.phone ?? '—'],
                  [w('limit'), money(c.credit_limit, currency)],
                  [w('available'), money(c.available_credit, currency)],
                ]} />
                </Fragment>
              ))}
            </tbody>
          </table></div>
          <Pager paged={paged} noun={w('nounCustomers')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}

      {/* A567: give an existing customer a credit limit */}
      {giving && (
        <GiveCreditPicker currency={currency} onClose={() => setGiving(false)}
          onGiven={(name, lim) => {
            setGiving(false);
            setMsg({ kind: 'ok', text: w('givenOk', { name, amount: money(lim, currency) }) });
            void loadList();
          }} />
      )}

      {/* Detail drawer */}
      {selected && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setSelected(null)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-white">{selected.name}</h2>
                <p className="text-xs text-gray-500">{selected.phone ? <span dir="ltr">{selected.phone}</span> : w('noPhone')}</p>
              </div>
              <button onClick={() => setSelected(null)} aria-label={cw('close')} className="text-gray-500 hover:text-white">✕</button>
            </div>

            {msg && (
              <div className={`mb-4 px-4 py-2.5 rounded-lg text-sm ${msg.kind === 'ok' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>{msg.text}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
              <div className="bg-gray-800 rounded-lg p-3"><p className="text-xs text-gray-500">{w('limit')}</p><p className="text-white font-semibold" dir="ltr">{money(selected.credit_limit, currency)}</p></div>
              <div className="bg-gray-800 rounded-lg p-3"><p className="text-xs text-gray-500">{w('owed')}</p><p className="text-yellow-400 font-semibold" dir="ltr">{money(selected.credit_balance, currency)}</p></div>
              <div className="bg-gray-800 rounded-lg p-3"><p className="text-xs text-gray-500">{w('available')}</p><p className="text-green-400 font-semibold" dir="ltr">{money(selected.available_credit, currency)}</p></div>
            </div>

            {/* Set limit — A585: the owner's; A587: a partner at one of their branches too */}
            {!setsLimits && <p className="text-xs text-gray-500 mb-4" data-testid="owner-sets-limits">{limitWords}</p>}
            {setsLimits && <div className="flex items-end gap-2 mb-4">
              <div className="flex-1">
                <label className="block text-sm text-gray-400 mb-1.5">{w('creditLimit')}</label>
                <input type="number" value={limit} onChange={e => setLimit(e.target.value)} min={0}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white" />
              </div>
              <button onClick={saveLimit} disabled={busy} className="px-4 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 text-white rounded-lg text-sm">{cw('save')}</button>
            </div>}

            {/* A595 D4: owed here / in total per branch, the limit at a branch, the owner's lock */}
            <CreditBranchPanel customerId={selected.id} limit={Number(selected.credit_limit) || 0} owedTotal={Number(selected.credit_balance) || 0}
              locked={locked} rows={branchRows} settings={creditSettings} partner={perms.isPartner} currency={currency} onChanged={refreshSelected} />

            {/* Record payment — A595: customers.credit_payment */}
            {mayRepay && (
            <div className="bg-gray-800/50 rounded-lg p-4 mb-4">
              <p className="text-white font-medium text-sm mb-3">{w('recordRepayment')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
                <input type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder={cw('amount')} min={0}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-600" />
                <select value={payMethod} onChange={e => setPayMethod(e.target.value)}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white">
                  <option value="cash">{w('cash')}</option><option value="mpesa">M-Pesa</option><option value="card">{w('card')}</option>
                </select>
                <input value={payRef} onChange={e => setPayRef(e.target.value)} placeholder={w('refOptional')}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-600" />
              </div>
              <button onClick={recordPayment} disabled={busy} className="px-4 py-2 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 text-white rounded-lg text-sm">{w('recordPayment')}</button>
            </div>
            )}

            {/* Adjustment — A595: customers.credit_adjust */}
            {mayAdjust && (
            <div className="bg-gray-800/50 rounded-lg p-4 mb-5">
              <p className="text-white font-medium text-sm mb-1">{w('manualAdjustment')}</p>
              <p className="text-xs text-gray-500 mb-3">{w('adjustmentHelp')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
                <input type="number" value={adjAmount} onChange={e => setAdjAmount(e.target.value)} placeholder={w('plusMinusAmount')}
                  className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-600" />
                <input value={adjNotes} onChange={e => setAdjNotes(e.target.value)} placeholder={w('reason')}
                  className="col-span-2 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white placeholder-gray-600" />
              </div>
              <button onClick={postAdjustment} disabled={busy} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white rounded-lg text-sm">{w('postAdjustment')}</button>
            </div>
            )}

            {/* Ledger */}
            <p className="text-white font-medium text-sm mb-2">{w('statement')}</p>
            {ledger.length === 0 ? <p className="text-gray-500 text-sm">{w('noTransactions')}</p> : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead><tr className="text-gray-500 text-start text-xs"><th className="pb-2">{cw('date')}</th><th className={`pb-2 ${DESK}`}>{cw('type')}</th><th className="pb-2 text-end">{cw('amount')}</th><th className={`pb-2 text-end ${DESK}`}>{w('balance')}</th><th className={`pb-2 ${DESK}`}>{w('note')}</th></tr></thead>
                <tbody>
                  {ledgerPaged.items.map(l => (
                    <Fragment key={l.id}>
                    <tr className="border-t border-gray-800">
                      <td className="py-2 text-gray-500"><span dir="ltr">{dateShort(l.created_at)}</span>
                        <ViewMore open={moreLedger.isOpen(l.id)} onClick={() => moreLedger.toggle(l.id)} />
                      </td>
                      <td className={`py-2 text-gray-300 ${DESK}`}>{LEDGER_TYPE[l.type] ? w(LEDGER_TYPE[l.type]) : l.type}</td>
                      <td dir="ltr" className={`py-2 text-end ${Number(l.amount) > 0 ? 'text-yellow-400' : 'text-green-400'}`}>{money(l.amount, currency, { sign: true })}</td>
                      <td className={`py-2 text-end text-gray-300 ${DESK}`}><span dir="ltr">{money(l.balance_after, currency)}</span></td>
                      <td className={`py-2 text-gray-500 ${DESK}`}><LedgerNote l={l} /></td>
                    </tr>
                    <MoreRow open={moreLedger.isOpen(l.id)} colSpan={2} items={[
                      [cw('type'), LEDGER_TYPE[l.type] ? w(LEDGER_TYPE[l.type]) : l.type],
                      [w('balance'), money(l.balance_after, currency)],
                      [w('note'), <LedgerNote l={l} />],
                    ]} />
                    </Fragment>
                  ))}
                </tbody>
              </table></div>
            )}
            {ledger.length > 0 && (
              <Pager paged={ledgerPaged} noun={w('nounLines')} onPage={setLedgerPage} onSize={n => { setLedgerPageSize(n); setLedgerPage(1); }} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
