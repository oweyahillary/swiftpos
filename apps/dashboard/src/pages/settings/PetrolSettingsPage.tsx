/**
 * PetrolSettingsPage.tsx
 * Route: /dashboard/settings/petrol
 * Converted to Tailwind — Session 2 Phase 2
 * NOTE: Tank gauge fill bar keeps inline style={{ width: `${level}%` }} — dynamic value.
 */
import { useState, useEffect, Fragment } from 'react';
import { api } from '../../lib/api';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';
import { useBranch } from '../../context/BranchContext';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { money, litres, litres as fmtLitres, dayTime } from '../../lib/format';
import { useBusiness } from '../../context/BusinessContext';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_PETROL_WORDS } from '@zaptill/core/words/office/setup/petrol';

interface Branch { id: string; name: string; }

interface Pump {
  id: string; name: string; sort_order: number;
  status: 'idle' | 'dispensing' | 'inactive' | 'error';
  fuel_product_id?: string;
  tank_id?: string;           // direct tank link (preferred over fuel_product_id for multi-tank stations)
}

interface FuelTank {
  id: string; name: string; fuel_product_id: string;
  capacity_litres: number; current_level: number; reorder_level: number;
}

interface FuelProduct {
  id: string; name: string; base_price: number; is_fuel: boolean;
  fuel_unit?: string; status: string;
}

interface BizSetting { key: string; value: string; }

type Tab = 'pumps' | 'tanks' | 'grades' | 'settings' | 'history';

function gradeColour(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('diesel'))  return '#f59e0b';
  if (n.includes('premium')) return '#a78bfa';
  if (n.includes('kero'))    return '#06b6d4';
  return '#22c55e'; // petrol / super / default
}

function pct(level: number, capacity: number): number {
  return capacity > 0 ? Math.min(100, Math.round((level / capacity) * 100)) : 0;
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none ${checked ? 'bg-swift-strong' : 'bg-gray-700'}`}
    >
      <span className={`absolute top-1 start-1 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0'}`} />
    </button>
  );
}

const PUMP_STATUS_CLS: Record<string, string> = {
  idle:       'bg-green-500/10 text-green-400',
  dispensing: 'bg-blue-500/10 text-blue-400',
  inactive:   'bg-gray-700/50 text-gray-400',
  error:      'bg-red-500/10 text-red-400',
};

export default function PetrolSettingsPage() {
  usePageLanguage();
  const w = useWords(SETUP_PETROL_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A pump's status and a product's status are stored values; only their words are shown.
  const pumpStatus = (s: string) => (s === 'idle' || s === 'dispensing' || s === 'inactive' || s === 'error' ? w(`status_${s}`) : s);
  const productStatus = (s: string) => (s === 'active' || s === 'inactive' ? w(`productStatus_${s}`) : s);
  const currency = useBusiness().business?.currency ?? 'KES';   // A471: the business currency, not a hard-coded KES
  const { branches } = useBranch();
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [tab, setTab]               = useState<Tab>('pumps');
  const [pumps, setPumps]           = useState<Pump[]>([]);
  const [tanks, setTanks]           = useState<FuelTank[]>([]);
  const [fuelProducts, setFuelProducts] = useState<FuelProduct[]>([]);
  const [settings, setSettings]     = useState<Record<string, string>>({});
  const [loading, setLoading]       = useState(true);
  const [toast, setToast]           = useState('');
  const [saving, setSaving]         = useState(false);
  const [history, setHistory]       = useState<any[]>([]);
  const [histLoading, setHistLoading] = useState(false);
  const moreGrade = useRowMore();
  const moreHist = useRowMore();

  const [editPump, setEditPump]     = useState<Partial<Pump> | null>(null);
  const [editTank, setEditTank]     = useState<Partial<FuelTank> | null>(null);
  const [stockEntry, setStockEntry] = useState<{ tank: FuelTank; litres: string } | null>(null);

  useEffect(() => { loadData(); }, []);

  useEffect(() => {
    if (tab === 'history') loadHistory();
  }, [tab]);

  async function loadData() {
    setLoading(true);
    try {
      const [pumpData, tankData, prodData, settingData] = await Promise.all([
        api.get<Pump[]>('/api/pumps'),
        api.get<FuelTank[]>('/api/fuel-tanks'),
        api.get<FuelProduct[]>('/api/products?is_fuel=true'),
        api.get<BizSetting[]>('/api/business/settings'),
      ]);
      setPumps((pumpData ?? []).sort((a, b) => a.sort_order - b.sort_order));
      setTanks(tankData ?? []);
      setFuelProducts((prodData ?? []).filter(p => p.is_fuel));
      const map: Record<string, string> = {};
      (settingData ?? []).forEach(s => { map[s.key] = s.value; });
      setSettings(map);
    } finally { setLoading(false); }
  }

  async function loadHistory() {
    setHistLoading(true);
    try {
      // Fetch last 50 stock movements for fuel products (sales + deliveries)
      const data = await api.get<any[]>('/api/fuel-tanks/movements?limit=50');
      setHistory(data ?? []);
    } catch { setHistory([]); }
    finally { setHistLoading(false); }
  }

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  async function savePump() {
    if (!editPump?.name?.trim()) return;
    setSaving(true);
    try {
      if (editPump.id) await api.patch(`/api/pumps/${editPump.id}`, editPump);
      else await api.post('/api/pumps', editPump);
      showToast(editPump.id ? w('pumpUpdated') : w('pumpCreated'));
      setEditPump(null); loadData();
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotSavePump'));
    } finally { setSaving(false); }
  }

  async function deletePump(id: string) {
    showConfirm({
      title: w('deletePumpTitle'),
      message: w('deletePumpMessage'),
      intent: 'destructive',
      confirmLabel: c('delete'),
      onConfirm: async () => {
        try {
          await api.delete(`/api/pumps/${id}`);
          showToast(w('pumpDeleted'));
          loadData();
        } catch (e) {
          showToast(e instanceof Error ? e.message : w('couldNotDeletePump'));
        }
      },
    });
  }

  async function saveTank() {
    if (!editTank?.name?.trim() || !editTank.fuel_product_id) return;
    setSaving(true);
    try {
      if (editTank.id) await api.patch(`/api/fuel-tanks/${editTank.id}`, editTank);
      else await api.post('/api/fuel-tanks', editTank);
      showToast(editTank.id ? w('tankUpdated') : w('tankCreated'));
      setEditTank(null); loadData();
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotSaveTank'));
    } finally { setSaving(false); }
  }

  async function recordDelivery() {
    if (!stockEntry) return;
    const litres = parseFloat(stockEntry.litres);
    if (isNaN(litres) || litres <= 0) return;
    try {
      await api.post(`/api/fuel-tanks/${stockEntry.tank.id}/delivery`, { litres });
      showToast(w('addedLitres', { litres, tank: stockEntry.tank.name }));
      setStockEntry(null); loadData();
    } catch (e) {
      showToast(e instanceof Error ? e.message : w('couldNotRecord'));
    }
  }

  async function saveSetting(key: string, value: string) {
    try {
      await api.post('/api/business/settings', { key, value });
      setSettings(prev => ({ ...prev, [key]: value }));
      showToast(c('saved'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : c('couldNotSave'));
    }
  }

  const lowTanks = tanks.filter(t => t.current_level <= t.reorder_level);

  const tabs: { key: Tab; label: string }[] = [
    { key: 'pumps',    label: w('tabPumps') },
    { key: 'tanks',    label: w('tabTanks') },
    { key: 'grades',   label: w('tabGrades') },
    { key: 'history',  label: w('tabHistory') },
    { key: 'settings', label: w('tabPolicies') },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-5xl">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-green-500 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{w('title')}</h1>
          <p className="text-sm text-gray-500 mt-1">{w('intro')}</p>
        </div>
        <div className="flex gap-2.5">
          {tab === 'pumps' && (
            <button
              onClick={() => setEditPump({ name: '', status: 'idle', sort_order: pumps.length })}
              className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors"
            >
              {w('addPump')}
            </button>
          )}
          {tab === 'tanks' && (
            <button
              onClick={() => setEditTank({ name: '', capacity_litres: 10000, current_level: 0, reorder_level: 2000 })}
              className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors"
            >
              {w('addTank')}
            </button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          { label: w('pumps'),    value: pumps.length, cls: 'text-white' },
          { label: w('idle'),     value: pumps.filter(p => p.status === 'idle').length, cls: 'text-green-400' },
          { label: w('tanks'),    value: tanks.length, cls: 'text-amber-400' },
          { label: w('lowTanks'), value: lowTanks.length, cls: lowTanks.length > 0 ? 'text-red-400' : 'text-green-400' },
        ].map(st => (
          <div key={st.label} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className={`text-2xl font-bold ${st.cls}`}>{st.value}</div>
            <div className="text-xs text-gray-500 mt-0.5">{st.label}</div>
          </div>
        ))}
      </div>

      {/* Low stock alert */}
      {lowTanks.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-2.5 text-sm text-red-300 mb-4">
          {w('belowReorder', { count: lowTanks.length })}{' '}
          {lowTanks.map(t => t.name).join(', ')}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-5 border-b border-gray-800 overflow-x-auto">
        {tabs.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm -mb-px border-b-2 transition-colors whitespace-nowrap ${
              tab === t.key ? 'border-swift text-swift-text' : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── PUMPS ── */}
      {tab === 'pumps' && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {pumps.length === 0 ? (
            <div className="col-span-full text-center text-gray-500 text-sm py-16">{w('noPumps')}</div>
          ) : pumps.map(pump => {
            const product = fuelProducts.find(fp => fp.id === pump.fuel_product_id);
            const assignedTank = tanks.find(t => t.id === pump.tank_id);
            const samegradeTanks = tanks.filter(t => t.fuel_product_id === pump.fuel_product_id);
            const needsTankLink = samegradeTanks.length > 1 && !pump.tank_id;
            return (
              <div key={pump.id} className={`bg-gray-900 border rounded-xl p-4 ${pump.status === 'error' ? 'border-red-500/30' : needsTankLink ? 'border-amber-500/40' : 'border-gray-800'}`}>
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <div className="text-base font-bold text-white">{pump.name}</div>
                    <div className="text-xs mt-0.5" style={{ color: product ? gradeColour(product.name) : '#64748b' }}>
                      {product ? product.name : w('noGrade')}
                    </div>
                    {assignedTank && (
                      <div className="text-xs text-gray-500 mt-0.5">
                        {w('tankLine', { tank: assignedTank.name, litres: litres(assignedTank.current_level, 0) })}
                      </div>
                    )}
                    {needsTankLink && (
                      <div className="text-xs text-amber-400 mt-0.5">
                        {w('multipleTanks', { grade: product?.name ?? '' })}
                      </div>
                    )}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${PUMP_STATUS_CLS[pump.status] ?? 'bg-gray-700/50 text-gray-400'}`}>
                    {pumpStatus(pump.status)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setEditPump({ ...pump })} className="px-2.5 py-1 text-xs text-swift-text border border-gray-700 rounded-md hover:border-swift/50 transition-colors">{c('edit')}</button>
                  <button onClick={() => deletePump(pump.id)} className="px-2.5 py-1 text-xs text-red-400 border border-red-500/20 rounded-md hover:bg-red-500/5 transition-colors">{c('delete')}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── WET STOCK / TANKS ── */}
      {tab === 'tanks' && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(280px,100%),1fr))] gap-4">
          {tanks.length === 0 ? (
            <div className="col-span-full text-center text-gray-500 text-sm py-16">{w('noTanks')}</div>
          ) : tanks.map(tank => {
            const product = fuelProducts.find(fp => fp.id === tank.fuel_product_id);
            const level   = pct(tank.current_level, tank.capacity_litres);
            const isLow   = tank.current_level <= tank.reorder_level;
            const colour  = product ? gradeColour(product.name) : '#3b82f6';
            const reorderPct = pct(tank.reorder_level, tank.capacity_litres);

            return (
              <div key={tank.id} className={`bg-gray-900 border rounded-xl p-4 ${isLow ? 'border-red-500/30' : 'border-gray-800'}`}>
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <div className="text-base font-bold text-white">{tank.name}</div>
                    {product && (
                      <div className="text-xs mt-0.5" style={{ color: gradeColour(product.name) }}>{product.name}</div>
                    )}
                  </div>
                  {isLow && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-red-500/15 text-red-300">{w('low')}</span>
                  )}
                </div>

                {/* Gauge bar — width is dynamic, must stay inline */}
                <div className="mb-3">
                  <div className="flex justify-between mb-1.5">
                    <span className="text-xs text-gray-500">{w('remaining', { litres: litres(tank.current_level, 0) })}</span>
                    <span className={`text-xs font-bold ${isLow ? 'text-red-400' : 'text-white'}`}>{level}%</span>
                  </div>
                  <div className="h-2 bg-gray-950 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{ width: `${level}%`, background: isLow ? '#ef4444' : colour }}
                    />
                  </div>
                  {/* Reorder marker — position is dynamic */}
                  <div className="relative h-1 mt-0.5">
                    <div
                      className="absolute top-0 w-0.5 h-1 bg-red-500 rounded-sm"
                      style={{ insetInlineStart: `${reorderPct}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 mb-3">
                  {[
                    { label: w('capacity'), val: litres(tank.capacity_litres, 0) },
                    { label: w('current'),  val: litres(tank.current_level, 0) },
                    { label: w('reorder'),  val: litres(tank.reorder_level, 0) },
                  ].map(({ label, val }) => (
                    <div key={label} className="text-center">
                      <div className="text-xs font-bold text-white">{val}</div>
                      <div className="text-[10px] text-gray-600">{label}</div>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button onClick={() => setEditTank({ ...tank })} className="flex-1 px-2.5 py-1.5 text-xs text-swift-text border border-gray-700 rounded-md hover:border-swift/50 transition-colors">{c('edit')}</button>
                  <button onClick={() => setStockEntry({ tank, litres: '' })} className="flex-1 px-2.5 py-1.5 text-xs text-swift-text border border-swift/20 rounded-md hover:bg-swift/5 transition-colors">{w('delivery')}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── FUEL GRADES ── */}
      {tab === 'grades' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-1">{w('gradePricing')}</h2>
          <p className="text-sm text-gray-500 mb-4">
            {w('gradePricingHint')}
          </p>
          <div className="overflow-x-auto"><table className="w-full">
            <thead>
              <tr className="border-b border-gray-800">
                {[w('grade'), w('pricePerLitre'), w('unit'), c('status'), ''].map((h, i) => (
                  <th key={i} className={`px-3 py-2.5 text-start text-xs font-semibold text-gray-500 uppercase tracking-wider${i === 2 || i === 3 ? ` ${DESK}` : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fuelProducts.length === 0 ? (
                <tr><td colSpan={5} className="text-center text-gray-600 py-6 text-sm">
                  {w('noFuelProducts')}
                </td></tr>
              ) : fuelProducts.map(fp => (
                <Fragment key={fp.id}>
                <tr className="border-b border-gray-800/50 hover:bg-gray-800/20 transition-colors">
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: gradeColour(fp.name) }} />
                      <span className="text-sm font-semibold text-white">{fp.name}</span>
                    </div>
                    <ViewMore open={moreGrade.isOpen(fp.id)} onClick={() => moreGrade.toggle(fp.id)} />
                  </td>
                  <td className="px-3 py-3 text-sm font-bold text-green-400" dir="ltr">{money(fp.base_price, currency)}</td>
                  <td className={`px-3 py-3 text-sm text-gray-500 ${DESK}`}>{fp.fuel_unit ?? 'L'}</td>
                  <td className={`px-3 py-3 ${DESK}`}>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${fp.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {productStatus(fp.status)}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <a href="/dashboard/products" className="text-xs text-swift-text hover:text-swift-text-hover no-underline">{w('editInProducts')}</a>
                  </td>
                </tr>
                <MoreRow open={moreGrade.isOpen(fp.id)} colSpan={3} items={[
                  [w('unit'), fp.fuel_unit ?? 'L'],
                  [c('status'), <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${fp.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                      {productStatus(fp.status)}
                    </span>],
                ]} />
                </Fragment>
              ))}
            </tbody>
          </table></div>
        </div>
      )}

      {/* ── STOCK HISTORY ── */}
      {tab === 'history' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
            <div>
              <h2 className="text-base font-bold text-white">{w('historyTitle')}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{w('historyHint')}</p>
            </div>
            <button onClick={loadHistory} className="text-xs text-gray-400 hover:text-white border border-gray-700 rounded-lg px-3 py-1.5 transition-colors">
              {c('refresh')}
            </button>
          </div>
          {histLoading ? (
            <div className="py-12 text-center text-gray-500 text-sm">{c('loading')}</div>
          ) : history.length === 0 ? (
            <div className="py-12 text-center text-gray-500 text-sm">
              {w('noMovements')}
            </div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full">
              <thead>
                <tr className="border-b border-gray-800">
                  {[c('date'), w('tank'), w('grade'), c('type'), w('litresCol'), w('levelAfter'), w('note')].map((h, i) => (
                    <th key={i} className={`px-4 py-3 text-start text-xs font-semibold text-gray-500 uppercase tracking-wider${i !== 0 && i !== 4 ? ` ${DESK}` : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {history.map((m: any, i: number) => {
                  const isSale     = m.movement_type === 'sale' || Number(m.quantity_change) < 0;
                  const isDelivery = m.movement_type === 'restock' || Number(m.quantity_change) > 0;
                  const litres     = Math.abs(Number(m.quantity_change));
                  return (
                    <Fragment key={i}>
                    <tr className="hover:bg-gray-800/30 transition-colors">
                      <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                        <span dir="ltr">{dayTime(m.created_at)}</span>
                        <ViewMore open={moreHist.isOpen(String(i))} onClick={() => moreHist.toggle(String(i))} />
                      </td>
                      <td className={`px-4 py-3 text-sm text-white font-medium ${DESK}`}>{m.tank_name ?? '—'}</td>
                      <td className={`px-4 py-3 text-sm text-gray-300 ${DESK}`}>{m.product_name ?? '—'}</td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                          isSale ? 'bg-red-500/10 text-red-400' : isDelivery ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'
                        }`}>
                          {isSale ? w('sale') : isDelivery ? w('deliveryIn') : m.movement_type}
                        </span>
                      </td>
                      <td className={`px-4 py-3 text-sm font-semibold tabular-nums ${isSale ? 'text-red-400' : 'text-green-400'}`} dir="ltr">
                        {isSale ? '−' : '+'}{fmtLitres(litres)}
                      </td>
                      <td className={`px-4 py-3 text-sm tabular-nums text-gray-300 ${DESK}`}>
                        {fmtLitres(m.quantity_after, 0, '—')}
                      </td>
                      <td className={`px-4 py-3 text-xs text-gray-500 max-w-[180px] truncate ${DESK}`}>{m.notes ?? '—'}</td>
                    </tr>
                    <MoreRow open={moreHist.isOpen(String(i))} colSpan={2} items={[
                      [w('tank'), m.tank_name ?? '—'],
                      [w('grade'), m.product_name ?? '—'],
                      [c('type'), <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                          isSale ? 'bg-red-500/10 text-red-400' : isDelivery ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'
                        }`}>
                          {isSale ? w('sale') : isDelivery ? w('deliveryIn') : m.movement_type}
                        </span>],
                      [w('levelAfter'), fmtLitres(m.quantity_after, 0, '—')],
                      [w('note'), m.notes ?? '—'],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </div>
      )}

      {/* ── POLICIES ── */}
      {tab === 'settings' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-4">{w('policies')}</h2>
          {[
            { key: 'fuel_show_litres_dispensed',    label: w('showLitres'),    type: 'toggle' },
            { key: 'fuel_require_attendant_name',   label: w('attendantName'), type: 'toggle' },
            { key: 'fuel_auto_print_receipt',       label: w('autoPrint'),     type: 'toggle' },
          ].map(setting => (
            <div key={setting.key} className="flex items-center justify-between py-3.5 border-b border-gray-800 last:border-0">
              <div className="text-sm font-medium text-gray-200">{setting.label}</div>
              <Toggle
                checked={settings[setting.key] !== 'false'}
                onChange={v => saveSetting(setting.key, String(v))}
              />
            </div>
          ))}
          <div className="flex items-center justify-between py-3.5">
            <div className="text-sm font-medium text-gray-200">{w('fuelUnit')}</div>
            <select
              className="bg-gray-950 border border-gray-700 rounded-lg text-white px-3 py-2 text-sm"
              value={settings['fuel_unit_display'] ?? 'L'}
              onChange={e => saveSetting('fuel_unit_display', e.target.value)}
            >
              <option value="L">{w('litresL')}</option>
              <option value="gal">{w('gallons')}</option>
            </select>
          </div>
        </div>
      )}

      {/* ── EDIT PUMP MODAL ── */}
      {editPump && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-base font-bold text-white">{editPump.id ? w('editName', { name: editPump.name ?? '' }) : w('addPumpTitle')}</h3>
              <button onClick={() => setEditPump(null)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('pumpName')}</label>
              <input className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none" placeholder={w('pumpNameExample')}
                value={editPump.name ?? ''} onChange={e => setEditPump(p => ({ ...p!, name: e.target.value }))} />
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('assignedGrade')}</label>
              <select className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                value={editPump.fuel_product_id ?? ''} onChange={e => setEditPump(p => ({ ...p!, fuel_product_id: e.target.value || undefined, tank_id: undefined }))}>
                <option value="">{w('multiGrade')}</option>
                {fuelProducts.map(fp => <option key={fp.id} value={fp.id}>{fp.name}</option>)}
              </select>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                {w('assignedTank')}
                <span className="ms-1.5 text-gray-600 font-normal normal-case">{w('assignedTankHint')}</span>
              </label>
              <select className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                value={editPump.tank_id ?? ''} onChange={e => setEditPump(p => ({ ...p!, tank_id: e.target.value || undefined }))}>
                <option value="">{w('autoTank')}</option>
                {tanks
                  .filter(t => !editPump.fuel_product_id || t.fuel_product_id === editPump.fuel_product_id)
                  .map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({litres(t.current_level, 0)} / {litres(t.capacity_litres, 0)})
                    </option>
                  ))}
              </select>
              {!editPump.tank_id && editPump.fuel_product_id && tanks.filter(t => t.fuel_product_id === editPump.fuel_product_id).length > 1 && (
                <p className="text-amber-400 text-xs mt-1.5">
                  {w('multipleGradeWarn')}
                </p>
              )}
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{c('status')}</label>
              <select className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                value={editPump.status ?? 'idle'} onChange={e => setEditPump(p => ({ ...p!, status: e.target.value as Pump['status'] }))}>
                <option value="idle">{w('idleAvailable')}</option>
                <option value="inactive">{w('inactiveOut')}</option>
                <option value="error">{w('errorAttention')}</option>
              </select>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('displayOrder')}</label>
              <input type="number" min={0} className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                value={editPump.sort_order ?? 0} onChange={e => setEditPump(p => ({ ...p!, sort_order: Number(e.target.value) }))} />
            </div>
            <div className="flex gap-2.5 mt-5">
              <button onClick={() => setEditPump(null)} className="flex-1 py-2.5 bg-transparent border border-gray-700 rounded-lg text-gray-400 text-sm cursor-pointer hover:border-gray-600 transition-colors">{c('cancel')}</button>
              <button onClick={savePump} disabled={saving} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 border-none rounded-lg text-white text-sm font-bold cursor-pointer transition-colors">
                {saving ? c('saving') : editPump.id ? c('save') : w('createPump')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT TANK MODAL ── */}
      {editTank && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-base font-bold text-white">{editTank.id ? w('editName', { name: editTank.name ?? '' }) : w('addTankTitle')}</h3>
              <button onClick={() => setEditTank(null)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('branchOptional')}</label>
              <select className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                value={(editTank as any).branch_id ?? ''}
                onChange={e => setEditTank(p => ({ ...p!, branch_id: e.target.value || null }))}>
                <option value="">{w('allBranchesWide')}</option>
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('tankName')}</label>
              <input className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none" placeholder={w('tankNameExample')}
                value={editTank.name ?? ''} onChange={e => setEditTank(p => ({ ...p!, name: e.target.value }))} />
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('fuelGrade')}</label>
              <select className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm"
                value={editTank.fuel_product_id ?? ''} onChange={e => setEditTank(p => ({ ...p!, fuel_product_id: e.target.value }))}>
                <option value="">{w('selectGrade')}</option>
                {fuelProducts.map(fp => <option key={fp.id} value={fp.id}>{fp.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: w('capacityL'), field: 'capacity_litres' as const },
                { label: w('currentL'),  field: 'current_level' as const },
                { label: w('reorderL'),  field: 'reorder_level' as const },
              ].map(({ label, field }) => (
                <div key={field} className="mb-4">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{label}</label>
                  <input type="number" min={0} className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none"
                    value={(editTank as any)[field] ?? ''} onChange={e => setEditTank(p => ({ ...p!, [field]: Number(e.target.value) }))} />
                </div>
              ))}
            </div>
            <div className="flex gap-2.5 mt-2">
              <button onClick={() => setEditTank(null)} className="flex-1 py-2.5 bg-transparent border border-gray-700 rounded-lg text-gray-400 text-sm cursor-pointer hover:border-gray-600 transition-colors">{c('cancel')}</button>
              <button onClick={saveTank} disabled={saving || !editTank.fuel_product_id} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 border-none rounded-lg text-white text-sm font-bold cursor-pointer transition-colors">
                {saving ? c('saving') : editTank.id ? c('save') : w('createTank')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELIVERY MODAL ── */}
      {stockEntry && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-sm shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-base font-bold text-white">{w('recordDeliveryTitle', { tank: stockEntry.tank.name })}</h3>
              <button onClick={() => setStockEntry(null)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              {w('currentLevel', { level: litres(stockEntry.tank.current_level, 0), capacity: litres(stockEntry.tank.capacity_litres, 0) })}
            </p>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('litresDelivered')}</label>
              <input type="number" min={0} step={100} autoFocus placeholder={w('example', { value: '5000' })}
                className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                value={stockEntry.litres} onChange={e => setStockEntry(p => p ? { ...p, litres: e.target.value } : p)} />
            </div>
            {stockEntry.litres && (
              <p className="text-sm text-green-400 mb-4">
                {w('newLevel')}{' '}
                {litres(Math.min(stockEntry.tank.current_level + parseFloat(stockEntry.litres || '0'), stockEntry.tank.capacity_litres), 0)}
              </p>
            )}
            <div className="flex gap-2.5">
              <button onClick={() => setStockEntry(null)} className="flex-1 py-2.5 bg-transparent border border-gray-700 rounded-lg text-gray-400 text-sm cursor-pointer hover:border-gray-600 transition-colors">{c('cancel')}</button>
              <button onClick={recordDelivery} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep border-none rounded-lg text-white text-sm font-bold cursor-pointer transition-colors">{w('recordDelivery')}</button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
