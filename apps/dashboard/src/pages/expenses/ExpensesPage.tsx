import { useState, useEffect, useCallback, Fragment } from 'react';
import { useToast } from '../../hooks/useToast';
import Toast from '../../components/Toast';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { useBranch } from '../../context/BranchContext';
import { usePermissions } from '../../context/PermissionsContext';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { localDateStr } from '../../lib/localDate';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { money, dateShort } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { DAILY_EXPENSES_WORDS } from '@zaptill/core/words/office/daily/expenses';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ExpenseCategory {
  id: string;
  name: string;
  created_at: string;
}

interface Expense {
  id: string;
  description: string;
  amount: number;
  expense_date: string;
  receipt_url: string | null;
  created_at: string;
  branch_id: string;
  branch_name: string | null;
  expense_category_id: string | null;
  category_name: string | null;
  paid_by: string | null;
  paid_by_name: string | null;
  recorded_by_name?: string | null;   // A361: who entered it (stamped by the cloud)
  approved_by_name?: string | null;   // 0.6.37 (A388): the manager who approved it at the POS
  payment_method?: string;            // 0.6.27: how it was paid (only cash leaves a drawer)
}

interface Branch {
  id: string;
  name: string;
}

interface StaffMember {
  id: string;
  name: string;
}

interface ExpenseForm {
  branch_id: string;
  expense_category_id: string;
  description: string;
  amount: string;
  paid_by: string;
  receipt_url: string;
  expense_date: string;
  payment_method: string;   // 0.6.27
}

const EMPTY_FORM: ExpenseForm = {
  branch_id: '',
  expense_category_id: '',
  description: '',
  amount: '',
  paid_by: '',
  receipt_url: '',
  expense_date: localDateStr(),
  payment_method: 'cash',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** 0.6.27: what an expense can be paid with (only cash leaves a drawer). */
const EXPENSE_METHODS = [
  { code: 'cash', name: 'Cash' }, { code: 'mpesa', name: 'M-Pesa' }, { code: 'card', name: 'Card' },
  { code: 'bank', name: 'Bank transfer' },
];



// ─── Component ────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  usePageLanguage();
  const w = useWords(DAILY_EXPENSES_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { business } = useBusiness();
  const { activeBranchId } = useBranch();
  const { can } = usePermissions();
  const currency = business?.currency ?? 'KES';
  const { toast, showToast } = useToast();

  // ── State ──────────────────────────────────────────────────────────────────

  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const more = useRowMore();   // A464: a phone shows Description, Amount and the actions
  const [expenses, setExpenses]       = useState<Expense[]>([]);
  const [total, setTotal]             = useState(0);
  const [categories, setCategories]   = useState<ExpenseCategory[]>([]);
  const [branches, setBranches]       = useState<Branch[]>([]);
  const [staff, setStaff]             = useState<StaffMember[]>([]);
  const [loading, setLoading]         = useState(true);

  // Filters
  const today = localDateStr();
  const firstOfMonth = localDateStr(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [filterFrom, setFilterFrom]         = useState(firstOfMonth);
  const [filterTo, setFilterTo]             = useState(today);
  const [filterCategory, setFilterCategory] = useState('');
  // A452 (owner, 2026-10-12): filter by how it was paid and who paid it; a subtotal per method while filtered.
  const [filterMethod, setFilterMethod]     = useState('');
  const [filterPayer, setFilterPayer]       = useState('');
  // A475: the list in pages (25 / 50 / 100, remembered in this browser).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.expenses');

  // Expense modal
  const [expenseModal, setExpenseModal] = useState<'add' | Expense | null>(null);
  const [form, setForm]                 = useState<ExpenseForm>(EMPTY_FORM);
  const [saving, setSaving]             = useState(false);
  const [formError, setFormError]       = useState('');

  // Category management
  const [catModal, setCatModal]         = useState<'add' | ExpenseCategory | null>(null);
  const [catName, setCatName]           = useState('');
  const [catSaving, setCatSaving]       = useState(false);
  const [catError, setCatError]         = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<ExpenseCategory | null>(null);

  // A452: the filters run on the period's rows (already loaded); the subtotals follow them.
  const methodOf = (e: Expense) => e.payment_method ?? 'cash';
  // The method's code is stored; its word is shown (M-Pesa is a brand; an unknown code as it came).
  const methodName = (code: string) => (code === 'cash' || code === 'card' || code === 'bank' ? w(`method_${code}`)
    : EXPENSE_METHODS.find(m => m.code === code)?.name ?? code);
  // A474 (owner, 2026-10-14: "payment method and who paid are empty"): the choices were only what the period's rows
  // held, so a period with no expenses offered nothing. Every method an expense can be paid with, and every staff member,
  // are always offered — plus any other found in the rows (an older method, someone since removed).
  const methodOptions = [...new Set([...EXPENSE_METHODS.map(m => m.code), ...expenses.map(methodOf)])];
  const payerOptions = [...new Map<string, string>([
    ...staff.map(s => [s.id, s.name] as [string, string]),
    ...expenses.filter(e => e.paid_by).map(e => [e.paid_by as string, e.paid_by_name ?? w('unknown')] as [string, string]),
  ]).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const shown = expenses.filter(e => (!filterMethod || methodOf(e) === filterMethod) && (!filterPayer || e.paid_by === filterPayer));
  const narrowed = !!(filterMethod || filterPayer);
  const shownTotal = shown.reduce((a, e) => a + Number(e.amount || 0), 0);
  const byMethod = [...shown.reduce((m, e) => m.set(methodOf(e), (m.get(methodOf(e)) ?? 0) + Number(e.amount || 0)), new Map<string, number>()).entries()]
    .sort((a, b) => b[1] - a[1]);
  // A475: one page of the filtered rows. The count, the total and the subtotals above stay over every filtered row.
  // A new period, branch or filter starts at page 1; an edit or delete keeps the page (clamped).
  useEffect(() => { setPage(1); }, [filterFrom, filterTo, filterCategory, filterMethod, filterPayer, activeBranchId]);
  const paged = paginate(shown, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  // ── Data loading ───────────────────────────────────────────────────────────

  const loadCategories = useCallback(async () => {
    try {
      const data = await api.get<ExpenseCategory[]>('/api/expenses/categories');
      setCategories(data ?? []);
    } catch { /* silent */ }
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('from', filterFrom);
      params.set('to', filterTo);
      if (activeBranchId) params.set('branch_id', activeBranchId);
      if (filterCategory) params.set('category_id', filterCategory);

      const data = await api.get<{ expenses: Expense[]; total: number }>(
        `/api/expenses?${params.toString()}`
      );
      setExpenses(data.expenses ?? []);
      setTotal(data.total ?? 0);
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }, [filterFrom, filterTo, activeBranchId, filterCategory]);

  const loadMeta = useCallback(async () => {
    try {
      const [branchData, staffData] = await Promise.all([
        api.get<Branch[]>('/api/branches'),
        api.get<StaffMember[]>('/api/staff'),
      ]);
      setBranches(branchData ?? []);
      setStaff(staffData ?? []);
    } catch { /* silent */ }
  }, []);

  useEffect(() => { loadCategories(); loadMeta(); }, [loadCategories, loadMeta]);
  useEffect(() => { loadExpenses(); }, [loadExpenses]);

  // ── Category handlers ──────────────────────────────────────────────────────

  const openAddCat = () => { setCatName(''); setCatError(''); setCatModal('add'); };
  const openEditCat = (cat: ExpenseCategory) => { setCatName(cat.name); setCatError(''); setCatModal(cat); };

  const saveCat = async () => {
    if (!catName.trim()) { setCatError(w('nameRequired')); return; }
    setCatSaving(true); setCatError('');
    try {
      if (catModal === 'add') {
        await api.post('/api/expenses/categories', { name: catName.trim() });
      } else {
        await api.patch(`/api/expenses/categories/${(catModal as ExpenseCategory).id}`, { name: catName.trim() });
      }
      await loadCategories();
      setCatModal(null);
    } catch (e: any) {
      setCatError(e.message ?? w('saveFailed'));
    } finally {
      setCatSaving(false);
    }
  };

  const deleteCat = async (cat: ExpenseCategory) => {
    try {
      await api.delete(`/api/expenses/categories/${cat.id}`);
      await loadCategories();
      setDeleteConfirm(null);
    } catch (e: any) {
      showToast(e.message ?? w('deleteFailed'), 'error');
    }
  };

  // ── Expense handlers ───────────────────────────────────────────────────────

  const openAddExpense = () => {
    setForm({
      ...EMPTY_FORM,
      branch_id: activeBranchId ?? (branches[0]?.id ?? ''),
      expense_date: today,
    });
    setFormError('');
    setExpenseModal('add');
  };

  const openEditExpense = (e: Expense) => {
    setForm({
      branch_id: e.branch_id,
      expense_category_id: e.expense_category_id ?? '',
      description: e.description,
      amount: String(e.amount),
      paid_by: e.paid_by ?? '',
      receipt_url: e.receipt_url ?? '',
      expense_date: e.expense_date,
      payment_method: e.payment_method ?? 'cash',
    });
    setFormError('');
    setExpenseModal(e);
  };

  const saveExpense = async () => {
    if (!form.branch_id)        { setFormError(w('branchRequired')); return; }
    if (!form.description.trim()) { setFormError(w('descRequired')); return; }
    const amount = parseFloat(form.amount);
    if (!form.amount || isNaN(amount) || amount <= 0) {
      setFormError(w('positiveAmount')); return;
    }

    setSaving(true); setFormError('');
    try {
      const payload = {
        branch_id: form.branch_id,
        expense_category_id: form.expense_category_id || undefined,
        description: form.description.trim(),
        amount,
        paid_by: form.paid_by || undefined,
        receipt_url: form.receipt_url || undefined,
        expense_date: form.expense_date,
        payment_method: form.payment_method,   // 0.6.27
      };

      if (expenseModal === 'add') {
        await api.post('/api/expenses', payload);
      } else {
        await api.patch(`/api/expenses/${(expenseModal as Expense).id}`, payload);
      }
      await loadExpenses();
      setExpenseModal(null);
    } catch (e: any) {
      setFormError(e.message ?? w('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const deleteExpense = async (id: string) => {
    // Deletion confirmed by the existing delete button — no browser confirm() needed
    try {
      await api.delete(`/api/expenses/${id}`);
      await loadExpenses();
    } catch (e: any) {
      showToast(e.message ?? w('deleteFailed'), 'error');
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const canManage = can('expenses.manage');

  return (
    <>
      <Toast toast={toast} />
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">{w('title')}</h1>
          <p className="text-gray-400 text-sm mt-0.5">{w('subtitle')}</p>
        </div>
        {canManage && (
          <button
            onClick={openAddExpense}
            className="px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg transition-colors"
          >
            {w('addExpenseBtn')}
          </button>
        )}
      </div>

      {/* Layout: categories sidebar + main table */}
      <div className="flex flex-col lg:flex-row gap-6 lg:items-start">

        {/* ── Categories panel ── */}
        <div className="w-full lg:w-56 lg:flex-shrink-0 bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800">
            <p className="text-white text-sm font-semibold">{w('categories')}</p>
            {canManage && (
              <button
                onClick={openAddCat}
                className="text-swift-text hover:text-swift-text-hover text-lg leading-none transition-colors"
                title={w('addCategory')}
              >+</button>
            )}
          </div>

          {/* All filter */}
          <button
            onClick={() => setFilterCategory('')}
            className={`w-full text-start px-4 py-2.5 text-sm transition-colors border-b border-gray-800/50 ${
              !filterCategory
                ? 'text-swift-text bg-swift/10'
                : 'text-gray-400 hover:text-white hover:bg-gray-800'
            }`}
          >
            {w('allCategories')}
          </button>

          {categories.map(cat => (
            <div
              key={cat.id}
              className={`group flex items-center justify-between px-4 py-2.5 border-b border-gray-800/50 transition-colors cursor-pointer ${
                filterCategory === cat.id
                  ? 'text-swift-text bg-swift/10'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
              onClick={() => setFilterCategory(cat.id)}
            >
              <span className="text-sm truncate flex-1">{cat.name}</span>
              {canManage && (
                <div className="flex gap-1 sm:opacity-0 sm:group-hover:opacity-100 flex-shrink-0 ms-1">
                  <button
                    onClick={e => { e.stopPropagation(); openEditCat(cat); }}
                    className="text-gray-500 hover:text-white text-xs transition-colors p-0.5"
                    title={c('edit')}
                  >✎</button>
                  <button
                    onClick={e => { e.stopPropagation(); setDeleteConfirm(cat); }}
                    className="text-gray-500 hover:text-red-400 text-xs transition-colors p-0.5"
                    title={c('delete')}
                  >✕</button>
                </div>
              )}
            </div>
          ))}

          {categories.length === 0 && (
            <p className="px-4 py-4 text-gray-600 text-xs text-center">{w('noCategories')}</p>
          )}
        </div>

        {/* ── Main expense log ── */}
        <div className="flex-1 min-w-0 space-y-4">

          {/* Filters bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-gray-900 border border-gray-800 rounded-lg px-3 py-2">
              <span className="text-gray-500 text-xs">{c('from')}</span>
              <input
                type="date"
                value={filterFrom}
                onChange={e => setFilterFrom(e.target.value)}
                className="bg-transparent text-white text-sm focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2 bg-gray-900 border border-gray-800 rounded-lg px-3 py-2">
              <span className="text-gray-500 text-xs">{c('to')}</span>
              <input
                type="date"
                value={filterTo}
                onChange={e => setFilterTo(e.target.value)}
                className="bg-transparent text-white text-sm focus:outline-none"
              />
            </div>

            {/* A452: how it was paid, and who paid */}
            <select data-testid="expense-filter-method" value={filterMethod} onChange={e => setFilterMethod(e.target.value)}
              className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none">
              <option value="">{w('allMethods')}</option>
              {methodOptions.map(m => <option key={m} value={m}>{methodName(m)}</option>)}
            </select>
            <select data-testid="expense-filter-payer" value={filterPayer} onChange={e => setFilterPayer(e.target.value)}
              className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none">
              <option value="">{w('everyonePaid')}</option>
              {payerOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            {narrowed && (
              <button onClick={() => { setFilterMethod(''); setFilterPayer(''); }} className="text-xs text-gray-400 hover:text-white underline">{c('clear')}</button>
            )}

            {/* Summary chip */}
            <div className="ms-auto flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2">
              <span className="text-red-400 text-xs font-medium">{narrowed ? w('filteredExpenses') : w('totalExpenses')}</span>
              <span className="text-red-300 text-sm font-bold" dir="ltr">{money(narrowed ? shownTotal : total, currency)}</span>
              {narrowed && <span className="text-red-400/70 text-xs">{w('ofTotal', { amount: money(total, currency) })}</span>}
            </div>
          </div>

          {/* A452: a subtotal per payment method while a filter is on */}
          {narrowed && shown.length > 0 && (
            <div data-testid="expense-method-subtotals" className="flex flex-wrap gap-2">
              {byMethod.map(([m, amt]) => (
                <div key={m} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm">
                  <span className="text-gray-400">{methodName(m)}</span>
                  <span className="ms-2 font-semibold text-white" dir="ltr">{money(amt, currency)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Table */}
          <div className="bg-gray-900 rounded-xl border border-gray-800 overflow-hidden">
            {loading ? (
              <div className="py-16 text-center text-gray-500 text-sm">{c('loading')}</div>
            ) : shown.length === 0 ? (
              <div className="py-16 text-center">
                <p className="text-3xl mb-3">💸</p>
                <p className="text-gray-400 text-sm font-medium">{narrowed ? w('noMatch') : w('noneFound')}</p>
                <p className="text-gray-600 text-xs mt-1">
                  {canManage ? w('clickAdd') : w('noneInPeriod')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-800">
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{c('date')}</th>
                      <th className="text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider">{c('description')}</th>
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{c('category')}</th>
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{c('branch')}</th>
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{w('colPaidWith')}</th>
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{w('colPaidBy')}</th>
                      <th className={`text-start text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider ${DESK}`}>{w('colRecordedBy')}</th>
                      <th className="text-end text-gray-500 text-xs font-semibold px-4 py-3 uppercase tracking-wider">{c('amount')}</th>
                      {canManage && <th className="px-4 py-3" />}
                    </tr>
                  </thead>
                  <tbody>
                    {paged.items.map(e => (
                      <Fragment key={e.id}>
                      <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors group">
                        <td className={`px-4 py-3 text-gray-300 whitespace-nowrap ${DESK}`}>{dateShort(e.expense_date)}</td>
                        <td className="px-4 py-3 text-white max-w-xs">
                          <span className="block truncate">{e.description}</span>
                          {e.receipt_url && (
                            <a
                              href={e.receipt_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-swift-text text-xs hover:underline"
                            >{w('receiptLink')}</a>
                          )}
                          <ViewMore open={more.isOpen(String(e.id))} onClick={() => more.toggle(String(e.id))} />
                        </td>
                        <td className={`px-4 py-3 ${DESK}`}>
                          {e.category_name ? (
                            <span className="px-2 py-0.5 bg-gray-800 text-gray-300 rounded text-xs">{e.category_name}</span>
                          ) : (
                            <span className="text-gray-600 text-xs">—</span>
                          )}
                        </td>
                        <td className={`px-4 py-3 text-gray-400 text-xs ${DESK}`}>{e.branch_name ?? '—'}</td>
                        <td className={`px-4 py-3 text-gray-400 text-xs ${DESK}`}>{methodName(e.payment_method ?? 'cash')}</td>
                        <td className={`px-4 py-3 text-gray-400 text-xs ${DESK}`}>{e.paid_by_name ?? '—'}</td>
                        <td className={`px-4 py-3 text-gray-400 text-xs ${DESK}`}>{e.recorded_by_name ?? '—'}
                          {e.approved_by_name && <span className="block text-[10px] text-gray-500">{w('approvedBy', { name: e.approved_by_name })}</span>}</td>
                        <td className="px-4 py-3 text-end font-semibold text-red-300 whitespace-nowrap" dir="ltr">
                          {money(e.amount, currency)}
                        </td>
                        {canManage && (
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 sm:opacity-0 sm:group-hover:opacity-100 justify-end transition-opacity">
                              <button
                                onClick={() => openEditExpense(e)}
                                className="text-gray-500 hover:text-white text-xs transition-colors"
                              >{c('edit')}</button>
                              <button
                                onClick={() => deleteExpense(e.id)}
                                className="text-gray-500 hover:text-red-400 text-xs transition-colors"
                              >{c('delete')}</button>
                            </div>
                          </td>
                        )}
                      </tr>
                      <MoreRow open={more.isOpen(String(e.id))} colSpan={canManage ? 3 : 2} items={[
                        [c('date'), dateShort(e.expense_date)],
                        [c('category'), e.category_name ? (
                          <span className="px-2 py-0.5 bg-gray-800 text-gray-300 rounded text-xs">{e.category_name}</span>
                        ) : '—'],
                        [c('branch'), e.branch_name ?? '—'],
                        [w('colPaidWith'), methodName(e.payment_method ?? 'cash')],
                        [w('colPaidBy'), e.paid_by_name ?? '—'],
                        [w('colRecordedBy'), <>{e.recorded_by_name ?? '—'}
                          {e.approved_by_name && <span className="block text-[10px] text-gray-500">{w('approvedBy', { name: e.approved_by_name })}</span>}</>],
                      ]} />
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-700">
                      <td colSpan={7} className={`px-4 py-3 text-gray-500 text-xs font-semibold ${DESK}`}>
                        {w('expensesN', { count: shown.length })}{narrowed ? w('filteredMark') : ''}
                      </td>
                      {/* A464: a phone shows one column before Amount */}
                      <td className="sm:hidden px-4 py-3 text-gray-500 text-xs font-semibold">
                        {w('expensesN', { count: shown.length })}{narrowed ? w('filteredMark') : ''}
                      </td>
                      <td className="px-4 py-3 text-end font-bold text-red-300" dir="ltr">
                        {money(narrowed ? shownTotal : total, currency)}
                      </td>
                      {canManage && <td />}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {!loading && shown.length > 0 && (
              <Pager paged={paged} noun="expenses" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
            )}
          </div>
        </div>
      </div>

      {/* ── Expense Modal ── */}
      {expenseModal !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-800">
              <h2 className="text-white font-semibold">
                {expenseModal === 'add' ? w('addExpense') : w('editExpense')}
              </h2>
            </div>

            <div className="px-6 py-5 space-y-4">
              {/* Date */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{c('date')}</label>
                <input
                  type="date"
                  value={form.expense_date}
                  onChange={e => setForm(f => ({ ...f, expense_date: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                />
              </div>

              {/* Branch */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{c('branch')} <span className="text-red-400">*</span></label>
                <select
                  value={form.branch_id}
                  onChange={e => setForm(f => ({ ...f, branch_id: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                >
                  <option value="">{w('selectBranch')}</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>

              {/* Category */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{c('category')}</label>
                <select
                  value={form.expense_category_id}
                  onChange={e => setForm(f => ({ ...f, expense_category_id: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                >
                  <option value="">{w('uncategorised')}</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{c('description')} <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  placeholder={w('descPlaceholder')}
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>

              {/* Amount */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('amountIn', { currency })} <span className="text-red-400">*</span></label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>

              {/* 0.6.27: paid with — cash comes out of a drawer; M-Pesa etc. off that method's total */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('colPaidWith')}</label>
                <select
                  value={form.payment_method}
                  onChange={e => setForm(f => ({ ...f, payment_method: e.target.value }))}
                  data-testid="expense-method"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                >
                  {EXPENSE_METHODS.map(m => <option key={m.code} value={m.code}>{methodName(m.code)}</option>)}
                </select>
              </div>

              {/* Paid by */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('colPaidBy')}</label>
                <select
                  value={form.paid_by}
                  onChange={e => setForm(f => ({ ...f, paid_by: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-swift"
                >
                  <option value="">{w('selectStaff')}</option>
                  {staff.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              {/* Receipt URL */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('receiptUrl')}</label>
                <input
                  type="url"
                  placeholder="https://…"
                  value={form.receipt_url}
                  onChange={e => setForm(f => ({ ...f, receipt_url: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>

              {formError && (
                <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3">
              <button
                onClick={() => setExpenseModal(null)}
                className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors"
              >{c('cancel')}</button>
              <button
                onClick={saveExpense}
                disabled={saving}
                className="px-5 py-2 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold rounded-lg transition-colors"
              >{saving ? c('saving') : w('saveExpenseBtn')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Category Modal ── */}
      {catModal !== null && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-800">
              <h2 className="text-white font-semibold">
                {catModal === 'add' ? w('newCategory') : w('renameCategory')}
              </h2>
            </div>

            <div className="px-6 py-5">
              <label className="block text-gray-400 text-xs mb-1.5">{w('categoryName')}</label>
              <input
                type="text"
                placeholder={w('categoryPlaceholder')}
                value={catName}
                onChange={e => setCatName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && saveCat()}
                autoFocus
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift"
              />
              {catError && (
                <p className="text-red-400 text-xs mt-2">{catError}</p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3">
              <button
                onClick={() => setCatModal(null)}
                className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors"
              >{c('cancel')}</button>
              <button
                onClick={saveCat}
                disabled={catSaving}
                className="px-5 py-2 bg-swift hover:bg-swift-light disabled:opacity-50 text-black text-sm font-semibold rounded-lg transition-colors"
              >{catSaving ? c('saving') : c('save')}</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
    </>
  );
}