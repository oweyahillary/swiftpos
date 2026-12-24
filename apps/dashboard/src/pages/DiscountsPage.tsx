import { useState, useEffect, useCallback, Fragment } from 'react';
import { api } from '../lib/api';
import { useBusiness } from '../context/BusinessContext';
import ConfirmModal, { useConfirm } from '../components/ConfirmModal';
import { DESK, useRowMore, ViewMore, MoreRow } from '../components/RowMore';
import { money, dateShort } from '../lib/format';
import Pager, { usePageSize } from '../components/Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { PEOPLE_DISCOUNTS_WORDS } from '@zaptill/core/words/office/people/discounts';

interface Discount {
  id: string;
  name: string;
  type: 'percentage' | 'fixed';
  value: number;
  applies_to: 'order' | 'item';
  promo_code: string | null;
  min_order_value: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  status: 'active' | 'inactive';
  created_at: string;
}

const EMPTY_FORM = {
  name: '',
  type: 'percentage' as 'percentage' | 'fixed',
  value: '',
  applies_to: 'order' as 'order' | 'item',
  promo_code: '',
  min_order_value: '',
  max_uses: '',
  expires_at: '',
};

export default function DiscountsPage() {
  usePageLanguage();
  const w = useWords(PEOPLE_DISCOUNTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { business } = useBusiness();
  const currency = business?.currency ?? 'KES';
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Discount | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);   // A475
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.discounts');
  const more = useRowMore();

  const fetchDiscounts = useCallback(async () => {
    try {
      const data = await api.get<Discount[]>('/api/discounts');
      setDiscounts(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDiscounts(); }, [fetchDiscounts]);

  function openCreate() {
    setEditTarget(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowForm(true);
  }

  function openEdit(d: Discount) {
    setEditTarget(d);
    setForm({
      name: d.name,
      type: d.type,
      value: String(d.value),
      applies_to: d.applies_to,
      promo_code: d.promo_code ?? '',
      min_order_value: d.min_order_value > 0 ? String(d.min_order_value) : '',
      max_uses: d.max_uses !== null ? String(d.max_uses) : '',
      expires_at: d.expires_at ? d.expires_at.split('T')[0] : '',
    });
    setError('');
    setShowForm(true);
  }

  async function handleSave() {
    setError('');
    if (!form.name.trim()) return setError(w('nameRequired'));
    if (!form.value || isNaN(Number(form.value)) || Number(form.value) <= 0) return setError(w('valuePositive'));
    if (form.type === 'percentage' && Number(form.value) > 100) return setError(w('percentMax'));

    setSaving(true);
    const payload = {
      name: form.name.trim(),
      type: form.type,
      value: Number(form.value),
      applies_to: form.applies_to,
      promo_code: form.promo_code.trim() || null,
      min_order_value: form.min_order_value ? Number(form.min_order_value) : 0,
      max_uses: form.max_uses ? Number(form.max_uses) : null,
      expires_at: form.expires_at || null,
      status: 'active',
    };

    try {
      if (editTarget) {
        await api.put(`/api/discounts/${editTarget.id}`, payload);
      } else {
        await api.post('/api/discounts', payload);
      }
      await fetchDiscounts();
      setShowForm(false);
    } catch (err: any) {
      setError(err.message ?? w('failedSave'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(d: Discount) {
    try {
      await api.patch(`/api/discounts/${d.id}/toggle`, {});
      await fetchDiscounts();
    } catch (err: any) {
      setError(err.message ?? w('failedToggle'));
    }
  }

  async function handleDelete(d: Discount) {
    showConfirm({
      title: w('deleteQ', { name: d.name }),
      message: c('cannotUndo'),
      intent: 'destructive',
      confirmLabel: c('delete'),
      onConfirm: async () => {
        await api.delete(`/api/discounts/${d.id}`);
        await fetchDiscounts();
      },
    });
  }

  function formatValue(d: Discount) {
    return d.type === 'percentage' ? `${d.value}%` : money(d.value, currency);
  }

  function isExpired(d: Discount) {
    return d.expires_at ? new Date(d.expires_at) < new Date() : false;
  }

  // A475: the discounts and promo codes in pages (25 / 50 / 100, remembered in this browser); an edit or a status
  // toggle keeps the page (clamped).
  const paged = paginate(discounts, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-950">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-white">{w('title')}<span className="text-[10px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 ms-2 align-middle">{w('allBranchesTag')}</span></h1>
          <p className="text-gray-500 text-sm mt-0.5">{w('countN', { count: discounts.length })}</p>
        </div>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg transition-colors"
        >
          {w('newBtn')}
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="text-center py-20 text-gray-500 text-sm">{w('loading')}</div>
      ) : discounts.length === 0 ? (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-16 text-center">
          <p className="text-3xl mb-3">🏷️</p>
          <p className="text-gray-400 text-sm font-medium">{w('none')}</p>
          <p className="text-gray-600 text-xs mt-1">{w('noneHelp')}</p>
          <button onClick={openCreate} className="mt-4 px-4 py-2 bg-swift hover:bg-swift-light text-black text-sm font-semibold rounded-lg transition-colors">
            {w('createFirst')}
          </button>
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800">
                <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{c('name')}</th>
                <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{w('value')}</th>
                <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('promoCode')}</th>
                <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('appliesTo')}</th>
                <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('usage')}</th>
                <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('expires')}</th>
                <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{c('status')}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {paged.items.map(d => {
                const expired = isExpired(d);
                return (
                  <Fragment key={d.id}>
                  <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-white font-medium">{d.name}</p>
                      {d.min_order_value > 0 && (
                        <p className="text-gray-500 text-xs">{w('minOrder', { amount: money(d.min_order_value, currency) })}</p>
                      )}
                      <ViewMore open={more.isOpen(d.id)} onClick={() => more.toggle(d.id)} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-green-400 font-semibold" dir="ltr">{formatValue(d)}</span>
                    </td>
                    <td className={`px-4 py-3 ${DESK}`}>
                      {d.promo_code ? (
                        <span className="font-mono text-xs bg-gray-800 text-yellow-400 px-2 py-1 rounded border border-gray-700">
                          {d.promo_code}
                        </span>
                      ) : (
                        <span className="text-gray-600 text-xs">—</span>
                      )}
                    </td>
                    <td className={`px-4 py-3 text-gray-400 ${DESK}`}>{d.applies_to === 'item' ? w('appliesItem') : w('appliesOrder')}</td>
                    <td className={`px-4 py-3 text-gray-400 ${DESK}`} dir="ltr">
                      {d.used_count}
                      {d.max_uses !== null && <span className="text-gray-600"> / {d.max_uses}</span>}
                    </td>
                    <td className={`px-4 py-3 ${DESK}`}>
                      {d.expires_at ? (
                        <span className={`text-xs ${expired ? 'text-red-400' : 'text-gray-400'}`}>
                          {expired ? '⚠ ' : ''}{dateShort(d.expires_at)}
                        </span>
                      ) : (
                        <span className="text-gray-600 text-xs">{w('never')}</span>
                      )}
                    </td>
                    <td className={`px-4 py-3 ${DESK}`}>
                      <button
                        onClick={() => handleToggle(d)}
                        className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                          d.status === 'active' && !expired
                            ? 'bg-green-500/10 text-green-400 border-green-500/20 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20'
                            : 'bg-gray-800 text-gray-500 border-gray-700 hover:bg-swift/10 hover:text-swift-text-hover hover:border-swift/20'
                        }`}
                      >
                        {d.status === 'active' ? c('active') : c('inactive')}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 justify-end">
                        <button onClick={() => openEdit(d)} className="text-xs text-gray-400 hover:text-white transition-colors">{c('edit')}</button>
                        <button onClick={() => handleDelete(d)} className="text-xs text-red-400 hover:text-red-300 transition-colors">{c('delete')}</button>
                      </div>
                    </td>
                  </tr>
                  <MoreRow open={more.isOpen(d.id)} colSpan={3} items={[
                    [w('promoCode'), d.promo_code ? (
                      <span className="font-mono text-xs bg-gray-800 text-yellow-400 px-2 py-1 rounded border border-gray-700">
                        {d.promo_code}
                      </span>
                    ) : (
                      <span className="text-gray-600 text-xs">—</span>
                    )],
                    [w('appliesTo'), d.applies_to === 'item' ? w('appliesItem') : w('appliesOrder')],
                    [w('usage'), <>
                      {d.used_count}
                      {d.max_uses !== null && <span className="text-gray-600"> / {d.max_uses}</span>}
                    </>],
                    [w('expires'), d.expires_at ? (
                        <span className={`text-xs ${expired ? 'text-red-400' : 'text-gray-400'}`}>
                          {expired ? '⚠ ' : ''}{dateShort(d.expires_at)}
                        </span>
                      ) : (
                        <span className="text-gray-600 text-xs">{w('never')}</span>
                      )],
                    [c('status'), <button
                        onClick={() => handleToggle(d)}
                        className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                          d.status === 'active' && !expired
                            ? 'bg-green-500/10 text-green-400 border-green-500/20 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20'
                            : 'bg-gray-800 text-gray-500 border-gray-700 hover:bg-swift/10 hover:text-swift-text-hover hover:border-swift/20'
                        }`}
                      >
                        {d.status === 'active' ? c('active') : c('inactive')}
                      </button>],
                  ]} />
                  </Fragment>
                );
              })}
            </tbody>
          </table></div>
          <Pager paged={paged} noun={w('nounDiscounts')} onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}

      {/* Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h2 className="text-white font-semibold text-lg mb-5">{editTarget ? w('editTitle') : w('newTitle')}</h2>

            {error && <p className="mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>}

            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('nameReq')}</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder={w('namePh')}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift"
                />
              </div>

              {/* Type + Value */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('typeReq')}</label>
                  <select
                    value={form.type}
                    onChange={e => setForm(f => ({ ...f, type: e.target.value as 'percentage' | 'fixed' }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-swift"
                  >
                    <option value="percentage">{w('percentage')}</option>
                    <option value="fixed">{w('fixed', { currency })}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('valueReq')}</label>
                  <input
                    type="number"
                    value={form.value}
                    onChange={e => setForm(f => ({ ...f, value: e.target.value }))}
                    placeholder={form.type === 'percentage' ? '0–100' : '0.00'}
                    min="0"
                    max={form.type === 'percentage' ? 100 : undefined}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>
              </div>

              {/* Applies to */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('appliesTo')}</label>
                <select
                  value={form.applies_to}
                  onChange={e => setForm(f => ({ ...f, applies_to: e.target.value as 'order' | 'item' }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-swift"
                >
                  <option value="order">{w('entireOrder')}</option>
                  <option value="item">{w('perItem')}</option>
                </select>
              </div>

              {/* Promo code */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('promoCode')} <span className="text-gray-600">{w('optionalParen')}</span></label>
                <input
                  value={form.promo_code}
                  onChange={e => setForm(f => ({ ...f, promo_code: e.target.value.toUpperCase() }))}
                  placeholder={w('promoPh')}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift font-mono"
                />
              </div>

              {/* Min order + Max uses */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('minOrderLabel', { currency })} <span className="text-gray-600">{w('optionalParen')}</span></label>
                  <input
                    type="number"
                    value={form.min_order_value}
                    onChange={e => setForm(f => ({ ...f, min_order_value: e.target.value }))}
                    placeholder="0"
                    min="0"
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 text-xs mb-1.5">{w('maxUses')} <span className="text-gray-600">{w('optionalParen')}</span></label>
                  <input
                    type="number"
                    value={form.max_uses}
                    onChange={e => setForm(f => ({ ...f, max_uses: e.target.value }))}
                    placeholder={w('unlimited')}
                    min="1"
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift"
                  />
                </div>
              </div>

              {/* Expires at */}
              <div>
                <label className="block text-gray-400 text-xs mb-1.5">{w('expiresOn')} <span className="text-gray-600">{w('optionalParen')}</span></label>
                <input
                  type="date"
                  value={form.expires_at}
                  onChange={e => setForm(f => ({ ...f, expires_at: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-swift"
                />
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowForm(false)} className="flex-1 px-4 py-2 text-sm text-gray-400 hover:text-white border border-gray-700 rounded-lg transition-colors">
                {c('cancel')}
              </button>
              <button onClick={handleSave} disabled={saving} className="flex-1 px-4 py-2 text-sm font-semibold bg-swift hover:bg-swift-light disabled:opacity-50 text-black rounded-lg transition-colors">
                {saving ? w('savingDots') : w('saveDiscount')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
