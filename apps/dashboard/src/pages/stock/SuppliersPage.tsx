import { useEffect, useState, Fragment } from 'react';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { api } from '../../lib/api';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import SupplierAccount from '../../components/SupplierAccount';   // A395
import { usePermissions } from '../../context/PermissionsContext';
import { useBusiness } from '../../context/BusinessContext';
import { useBranch } from '../../context/BranchContext';
import { money } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_SUPPLIERS_WORDS } from '@zaptill/core/words/office/catalogue/suppliers';

// A395: what is owed to each supplier (only for someone holding payables.manage — the owner by default).
interface Position { id: string; balance: number; overdue: number; dueSoon: number; openBills: number }
interface Summary { owed: number; overdue: number; dueSoon: number; suppliers: Position[] }

interface Supplier {
  id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  status: 'active' | 'inactive';
  created_at: string;
}

const EMPTY: Omit<Supplier, 'id' | 'created_at'> = {
  name: '', contact_name: '', email: '', phone: '', address: '', notes: '', status: 'active',
};

export default function SuppliersPage() {
  usePageLanguage();
  const w = useWords(CATALOGUE_SUPPLIERS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [modal, setModal]         = useState<'add' | Supplier | null>(null);
  const [form, setForm]           = useState<typeof EMPTY>(EMPTY);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState('');
  const { can } = usePermissions();
  const canPay = can('payables.manage');
  const seesBills = canPay || can('payables.view');   // A518: payables.view reads the accounts, records nothing
  const more = useRowMore();   // A464: a phone shows Supplier, Owed and the actions
  const { business } = useBusiness();
  const { branches } = useBranch();
  const currency = (business as { currency?: string } | null)?.currency || 'KES';
  const [summary, setSummary]     = useState<Summary | null>(null);
  const [account, setAccount]     = useState<string | null>(null);
  const owedOf = (id: string) => summary?.suppliers.find(p => p.id === id);

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.get<Supplier[]>('/api/stock/suppliers');
      setSuppliers(data);
      if (seesBills) setSummary(await api.get<Summary>('/api/payables/summary').catch(() => null));
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [seesBills]);   // eslint-disable-line react-hooks/exhaustive-deps

  const openAdd = () => { setForm(EMPTY); setError(''); setModal('add'); };
  const openEdit = (s: Supplier) => {
    setForm({ name: s.name, contact_name: s.contact_name ?? '', email: s.email ?? '',
              phone: s.phone ?? '', address: s.address ?? '', notes: s.notes ?? '', status: s.status });
    setError('');
    setModal(s);
  };

  const save = async () => {
    if (!form.name.trim()) { setError(w('nameRequired')); return; }
    setSaving(true); setError('');
    try {
      if (modal === 'add') {
        await api.post('/api/stock/suppliers', form);
      } else {
        await api.patch(`/api/stock/suppliers/${(modal as Supplier).id}`, form);
      }
      await load();
      setModal(null);
    } catch (e: any) {
      setError(e?.message ?? w('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (s: Supplier) => {
    showConfirm({
      title: w('deactivateAsk', { name: s.name }),
      message: w('deactivateHelp'),
      intent: 'warning',
      confirmLabel: w('deactivate'),
      onConfirm: async () => {
        await api.delete(`/api/stock/suppliers/${s.id}`);
        await load();
      },
    });
    // catch { /* silent */ }
  };

  const filtered = suppliers.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    (s.contact_name ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (s.email ?? '').toLowerCase().includes(search.toLowerCase())
  );
  // A475: the list in pages (25 / 50 / 100, remembered in this browser). The owed cards are over every supplier.
  // A new search → page 1; an edit keeps the page (clamped).
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.suppliers');
  useEffect(() => { setPage(1); }, [search]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  if (account) {
    return (
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <SupplierAccount supplierId={account} currency={currency} business={business}
          branches={branches.map(b => ({ id: b.id, name: b.name }))} onClose={() => { setAccount(null); load(); }}
          canPay={canPay} canReturn={canPay || can('inventory.receive')} />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold text-white">{w('title')}<span className="text-[10px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 ms-2 align-middle">{w('allBranches')}</span></h1>
          <p className="text-gray-500 text-sm mt-0.5">{w('activeN', { count: suppliers.filter(s => s.status === 'active').length })}</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-swift hover:bg-swift-light text-black font-semibold text-sm px-4 py-2 rounded-lg transition-colors"
        >
          {w('addPlus')}
        </button>
      </div>

      {/* A395: what is owed, at a glance */}
      {seesBills && summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5" data-testid="payables-summary">
          {[
            { label: w('youOwe'), value: money(summary.owed, currency), cls: 'text-white' },
            { label: w('overdue'), value: money(summary.overdue, currency), cls: summary.overdue > 0 ? 'text-red-400' : 'text-gray-400' },
            { label: w('dueWeek'), value: money(summary.dueSoon, currency), cls: summary.dueSoon > 0 ? 'text-amber-400' : 'text-gray-400' },
          ].map(x => (
            <div key={x.label} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <p className="text-gray-500 text-xs">{x.label}</p>
              <p className={`text-xl font-semibold mt-1 ${x.cls}`} dir="ltr">{x.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Search */}
      <div className="mb-4">
        <input
          type="text"
          placeholder={w('search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full max-w-sm bg-gray-900 border border-gray-800 text-white text-sm rounded-lg px-3 py-2 outline-none focus:border-swift"
        />
      </div>

      {/* Table */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-gray-500 text-sm">{c('loading')}</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-3xl mb-3">🏭</p>
            <p className="text-white font-medium mb-1">{search ? w('noResults') : w('noSuppliers')}</p>
            <p className="text-gray-500 text-sm">{search ? w('tryDifferent') : w('addFirst')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800 text-gray-500 text-xs uppercase tracking-wide">
                  <th className="text-start px-5 py-3">{w('supplier')}</th>
                  <th className={`text-start px-5 py-3 ${DESK}`}>{w('contact')}</th>
                  <th className={`text-start px-5 py-3 ${DESK}`}>{w('email')}</th>
                  <th className={`text-start px-5 py-3 ${DESK}`}>{w('phone')}</th>
                  <th className={`text-start px-5 py-3 ${DESK}`}>{w('status')}</th>
                  {seesBills && <th className="text-end px-5 py-3">{w('owed')}</th>}
                  <th className="px-5 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map(s => (
                  <Fragment key={s.id}>
                  <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <span className="text-white font-medium">{s.name}</span>
                      {s.address && <p className="text-gray-500 text-xs mt-0.5 truncate max-w-xs">{s.address}</p>}
                      <ViewMore open={more.isOpen(String(s.id))} onClick={() => more.toggle(String(s.id))} />
                    </td>
                    <td className={`px-5 py-3.5 text-gray-300 ${DESK}`}>{s.contact_name ?? '—'}</td>
                    <td className={`px-5 py-3.5 text-gray-300 ${DESK}`}>{s.email ?? '—'}</td>
                    <td className={`px-5 py-3.5 text-gray-300 ${DESK}`}>{s.phone ?? '—'}</td>
                    <td className={`px-5 py-3.5 ${DESK}`}>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        s.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'
                      }`}>
                        {s.status === 'active' ? w('statusActive') : w('statusInactive')}
                      </span>
                    </td>
                    {seesBills && (() => {
                      const o = owedOf(s.id);
                      return (
                        <td className="px-5 py-3.5 text-end whitespace-nowrap">
                          <span dir="ltr" className={o && o.balance > 0 ? 'text-white' : 'text-gray-500'}>{o ? money(o.balance, currency) : '—'}</span>
                          {o && o.overdue > 0 && <p className="text-red-400 text-xs mt-0.5">{w('overdueAmount', { amount: money(o.overdue, currency) })}</p>}
                        </td>
                      );
                    })()}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2 justify-end">
                        {seesBills && (
                          <button
                            onClick={() => setAccount(s.id)}
                            className="text-swift-text hover:text-white text-xs px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                          >
                            {w('account')}
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(s)}
                          className="text-gray-500 hover:text-white text-xs px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                        >
                          {c('edit')}
                        </button>
                        {s.status === 'active' && (
                          <button
                            onClick={() => deactivate(s)}
                            className="text-gray-500 hover:text-red-400 text-xs px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                          >
                            {w('deactivate')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  <MoreRow open={more.isOpen(String(s.id))} colSpan={seesBills ? 3 : 2} items={[
                    [w('contact'), s.contact_name ?? '—'],
                    [w('email'), s.email ?? '—'],
                    [w('phone'), s.phone ?? '—'],
                    [w('status'), <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        s.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'
                      }`}>
                        {s.status === 'active' ? w('statusActive') : w('statusInactive')}
                      </span>],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!loading && filtered.length > 0 && (
          <Pager paged={paged} noun="suppliers" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>

      {/* Modal */}
      {modal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md max-h-[90vh] overflow-auto">
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-800">
              <h2 className="text-white font-semibold text-base">
                {modal === 'add' ? w('addSupplier') : w('editSupplier')}
              </h2>
              <button onClick={() => setModal(null)} className="text-gray-500 hover:text-white text-lg">✕</button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('nameStar')}</label>
                <input
                  className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder={w('namePlaceholder')}
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('contactName')}</label>
                  <input
                    className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                    value={form.contact_name ?? ''}
                    onChange={e => setForm(f => ({ ...f, contact_name: e.target.value }))}
                    placeholder={w('contactPlaceholder')}
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('phone')}</label>
                  <input
                    dir="ltr"
                    className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                    value={form.phone ?? ''}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                    placeholder="+254…"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('email')}</label>
                <input
                  dir="ltr"
                  type="email"
                  className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                  value={form.email ?? ''}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  placeholder="supplier@example.com"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('address')}</label>
                <input
                  className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                  value={form.address ?? ''}
                  onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  placeholder={w('addressPlaceholder')}
                />
              </div>

              <div>
                <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('notes')}</label>
                <textarea
                  className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift resize-none"
                  value={form.notes ?? ''}
                  onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  rows={2}
                  placeholder={w('notesPlaceholder')}
                />
              </div>

              {modal !== 'add' && (
                <div>
                  <label className="block text-xs text-gray-500 uppercase tracking-wide mb-1.5">{w('status')}</label>
                  <select
                    className="w-full bg-gray-800 border border-gray-700 text-white text-sm rounded-lg px-3 py-2.5 outline-none focus:border-swift"
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as 'active' | 'inactive' }))}
                  >
                    <option value="active">{w('active')}</option>
                    <option value="inactive">{w('inactive')}</option>
                  </select>
                </div>
              )}

              {error && <p className="text-red-400 text-sm">{error}</p>}
            </div>

            <div className="flex gap-3 px-6 pb-6">
              <button
                onClick={() => setModal(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-medium py-2.5 rounded-lg transition-colors"
              >
                {c('cancel')}
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-50 text-black font-semibold text-sm py-2.5 rounded-lg transition-colors"
              >
                {saving ? c('saving') : modal === 'add' ? w('addSupplier') : c('saveChanges')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
