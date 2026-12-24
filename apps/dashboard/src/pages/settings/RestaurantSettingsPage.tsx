/**
 * RestaurantSettingsPage.tsx
 * Route: /dashboard/settings/restaurant
 */
import { useState, useEffect } from 'react';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import FloorPlanTab from './FloorPlanTab';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_RESTAURANT_WORDS } from '@zaptill/core/words/office/setup/restaurant';

interface Branch { id: string; name: string; }

interface Table {
  id: string; name: string; capacity: number; sort_order: number;
  slot_type: 'dining'; zone?: string; shape?: 'rect' | 'circle';
  pos_x?: number; pos_y?: number;
}

interface BizSetting { key: string; value: string; }

type Tab = 'tables' | 'floor_plan' | 'service' | 'periods';

const SECTION_CLS: Record<string, string> = {
  'Main Hall': 'text-blue-400 border-blue-500/30 bg-blue-500/5',
  'Terrace':   'text-green-400 border-green-500/30 bg-green-500/5',
  'Private':   'text-violet-400 border-violet-500/30 bg-violet-500/5',
  'Bar':       'text-amber-400 border-amber-500/30 bg-amber-500/5',
  'VIP':       'text-pink-400 border-pink-500/30 bg-pink-500/5',
};
const SECTION_DOT: Record<string, string> = {
  'Main Hall': 'bg-blue-400',
  'Terrace':   'bg-green-400',
  'Private':   'bg-violet-400',
  'Bar':       'bg-amber-400',
  'VIP':       'bg-pink-400',
};
const DEFAULT_CLS = 'text-gray-400 border-gray-600/30 bg-gray-800/30';
const DEFAULT_DOT = 'bg-gray-400';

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

export default function RestaurantSettingsPage() {
  usePageLanguage();
  const w = useWords(SETUP_RESTAURANT_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // 'Main Hall' is the stored default section of a new table (data); only what is drawn is translated.
  const sectionName = (s: string) => (s === 'Main Hall' ? w('mainHall') : s);
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  // Match the sidebar's dynamic label exactly ("Café Setup" / "Restaurant Setup")
  // — this page is shared by café and restaurant business types.
  const { business } = useBusiness();
  const pageTitle = business?.type === 'restaurant' ? w('title_restaurant') : business?.type === 'cafe' ? w('title_cafe') : w('title_other');
  const [tab, setTab]             = useState<Tab>('tables');
  const [tables, setTables]       = useState<Table[]>([]);
  const [settings, setSettings]   = useState<Record<string, string>>({});
  const [branches, setBranches]   = useState<Branch[]>([]);
  const [loading, setLoading]     = useState(true);
  const [editTable, setEditTable] = useState<Partial<Table> | null>(null);
  const [saving, setSaving]       = useState(false);
  const [toast, setToast]         = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [bulkOpen, setBulkOpen]   = useState(false);
  const [bulkCount, setBulkCount] = useState(10);

  useEffect(() => { loadData(); }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [settingData, branchData] = await Promise.all([
        api.get<BizSetting[]>('/api/business/settings'),
        api.get<Branch[]>('/api/branches'),
      ]);
      const map: Record<string, string> = {};
      (settingData ?? []).forEach(s => { map[s.key] = s.value; });
      setSettings(map);
      const bList = branchData ?? [];
      setBranches(bList);
      // Auto-select first branch if none selected
      if (!selectedBranchId && bList.length > 0) {
        setSelectedBranchId(bList[0].id);
        await loadTables(bList[0].id);
      } else if (selectedBranchId) {
        await loadTables(selectedBranchId);
      }
    } finally { setLoading(false); }
  }

  async function loadTables(branchId: string) {
    if (!branchId) return;
    const data = await api.get<Table[]>(`/api/tables?branch_id=${branchId}`);
    setTables((data ?? []).sort((a, b) => a.sort_order - b.sort_order));
  }

  async function onBranchChange(branchId: string) {
    setSelectedBranchId(branchId);
    setTables([]);
    if (branchId) await loadTables(branchId);
  }

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  async function saveTable() {
    if (!editTable?.name?.trim()) return;
    setSaving(true);
    try {
      if (editTable.id) {
        await api.patch(`/api/tables/${editTable.id}`, editTable);
      } else {
        await api.post('/api/tables', { ...editTable, slot_type: 'dining', branch_id: selectedBranchId });
      }
      showToast(editTable.id ? w('tableUpdated') : w('tableCreated'));
      setEditTable(null);
      if (selectedBranchId) await loadTables(selectedBranchId);
    } catch (e) {
      // Without this, api.post throwing on any non-2xx (403/400/500) skipped the
      // toast + close + reload silently — the "adding tables does nothing" symptom
      // (A135). Surface the real reason so the failure is visible and diagnosable.
      showToast(e instanceof Error ? e.message : w('couldNotSaveTable'));
    } finally { setSaving(false); }
  }

  // Bulk create N tables named T{next}… continuing after any existing T-number,
  // so a venue can be seeded in one go (A137). Reuses the single-create endpoint;
  // individual failures are skipped, and if none succeed the real error surfaces.
  async function bulkCreate() {
    const n = Math.max(1, Math.min(100, Math.floor(bulkCount || 0)));
    if (!selectedBranchId) { showToast(w('pickBranch')); return; }
    setSaving(true);
    const existing = new Set(tables.map(t => t.name));
    let next = 0;
    for (const t of tables) { const m = /^T(\d+)$/.exec(t.name); if (m) next = Math.max(next, Number(m[1])); }
    let created = 0; let firstErr: unknown = null;
    try {
      for (let i = 0; i < n; i++) {
        next += 1;
        let name = `T${next}`;
        while (existing.has(name)) { next += 1; name = `T${next}`; }
        existing.add(name);
        try {
          await api.post('/api/tables', { name, capacity: 4, sort_order: tables.length + created, slot_type: 'dining', branch_id: selectedBranchId });
          created += 1;
        } catch (e) { if (!firstErr) firstErr = e; }
      }
      setBulkOpen(false);
      if (selectedBranchId) await loadTables(selectedBranchId);
      if (created === 0) showToast(firstErr instanceof Error ? firstErr.message : w('couldNotCreate'));
      else showToast(created === n ? w('createdN', { count: created }) : w('createdOf', { count: created, total: n }));
    } finally { setSaving(false); }
  }

  async function deleteTable(id: string) {
    showConfirm({
      title: w('deleteTitle'),
      message: w('deleteMessage'),
      intent: 'destructive',
      confirmLabel: c('delete'),
      onConfirm: async () => {
        try {
          await api.delete(`/api/tables/${id}`);
          showToast(w('tableDeleted'));
          if (selectedBranchId) await loadTables(selectedBranchId);
        } catch (e) {
          showToast(e instanceof Error ? e.message : w('couldNotDeleteTable'));
        }
      },
    });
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

  const sections = [...new Set(tables.map(t => t.zone || 'Main Hall'))];
  const stats = {
    total:    tables.length,
    covers:   tables.reduce((s, t) => s + t.capacity, 0),
    sections: sections.length,
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: 'tables',     label: w('tabTables') },
    { key: 'floor_plan', label: w('tabFloor') },
    { key: 'service',    label: w('tabService') },
    { key: 'periods',    label: w('tabPeriods') },
  ];

  return (
    <div className="p-4 sm:p-6 max-w-5xl">
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-green-500 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex items-start justify-between flex-wrap gap-3 mb-5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{pageTitle}</h1>
          <p className="text-sm text-gray-500 mt-1">{w('intro')}</p>
        </div>
        {tab === 'tables' && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setBulkOpen(true)}
              className="px-4 py-2 border border-gray-700 hover:border-swift/50 text-gray-300 text-sm font-semibold rounded-lg transition-colors"
            >
              {w('addMultiple')}
            </button>
            <button
              onClick={() => setEditTable({ name: '', capacity: 4, sort_order: tables.length, slot_type: 'dining', zone: 'Main Hall', shape: 'rect' })}
              className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors"
            >
              {w('addTable')}
            </button>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {[
          { label: w('totalTables'),  value: stats.total,    cls: 'text-white' },
          { label: w('totalCovers'),  value: stats.covers,   cls: 'text-blue-400' },
          { label: w('sections'),     value: stats.sections, cls: 'text-violet-400' },
          { label: w('avgCapacity'),  value: stats.total ? Math.round(stats.covers / stats.total) : 0, cls: 'text-green-400' },
        ].map(st => (
          <div key={st.label} className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className={`text-2xl font-bold ${st.cls}`}>{st.value}</div>
            <div className="text-xs text-gray-500 mt-0.5">{st.label}</div>
          </div>
        ))}
      </div>

      {/* Branch picker — shown on Tables and Floor Plan tabs */}
      {(tab === 'tables' || tab === 'floor_plan') && branches.length > 1 && (
        <div className="flex items-center gap-3 mb-4">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{c('branch')}</label>
          <select
            className="bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none"
            value={selectedBranchId}
            onChange={e => onBranchChange(e.target.value)}
          >
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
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

      {/* ── TABLES ── */}
      {tab === 'tables' && (
        <div>
          {loading ? (
            <div className="text-center text-gray-500 text-sm py-10">{c('loading')}</div>
          ) : tables.length === 0 ? (
            <div className="text-center py-16">
              <div className="text-4xl mb-3">🪑</div>
              <div className="text-gray-500 text-sm">{w('noTables')}</div>
              <div className="flex items-center justify-center gap-2 mt-4">
                <button
                  onClick={() => setEditTable({ name: '', capacity: 4, sort_order: 0, slot_type: 'dining', zone: 'Main Hall' })}
                  className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors"
                >
                  {w('addFirstTable')}
                </button>
                <button
                  onClick={() => setBulkOpen(true)}
                  className="px-4 py-2 border border-gray-700 hover:border-swift/50 text-gray-300 text-sm font-semibold rounded-lg transition-colors"
                >
                  {w('createSeveral')}
                </button>
              </div>
            </div>
          ) : sections.map(section => {
            const dot  = SECTION_DOT[section] ?? DEFAULT_DOT;
            const card = SECTION_CLS[section] ?? DEFAULT_CLS;
            const sectionTables = tables.filter(t => (t.zone || 'Main Hall') === section);
            return (
              <div key={section} className="mb-6">
                <div className="flex items-center gap-2 mb-3">
                  <div className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-widest">{sectionName(section)}</span>
                  <span className="text-xs text-gray-600">{w('tablesN', { count: sectionTables.length })}</span>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-2.5">
                  {sectionTables.map(table => (
                    <div key={table.id} className={`border-2 rounded-xl py-3.5 px-2.5 ${card}`}>
                      <div className="flex justify-center mb-2.5">
                        <div className={`flex items-center justify-center text-xs font-bold border-2 border-current/60 bg-current/10 ${
                          table.shape === 'circle' ? 'w-12 h-12 rounded-full' : 'w-12 h-8 rounded-lg'
                        }`}>
                          {table.name}
                        </div>
                      </div>
                      <div className="text-xs text-gray-500 text-center mb-2">{w('coversN', { count: table.capacity })}</div>
                      <div className="flex gap-1.5 justify-center">
                        <button onClick={() => setEditTable({ ...table })} className="px-2 py-1 text-[11px] text-swift-text border border-gray-700 rounded-md hover:border-swift/50 transition-colors">{c('edit')}</button>
                        <button onClick={() => deleteTable(table.id)} className="px-2 py-1 text-[11px] text-red-400 border border-red-500/20 rounded-md hover:bg-red-500/5 transition-colors">{w('del')}</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── FLOOR PLAN ── */}
      {tab === 'floor_plan' && (
        selectedBranchId
          ? <FloorPlanTab branchId={selectedBranchId} />
          : <div className="text-center py-12 text-gray-500 text-sm">{w('selectBranchFloor')}</div>
      )}

      {/* ── SERVICE SETTINGS ── */}
      {tab === 'service' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-1">{w('serviceModel')}</h2>
          <p className="text-sm text-gray-500 mb-4">{w('serviceModelHint')}</p>
          <div className="grid grid-cols-2 gap-3 mb-6">
            {[
              { value: 'pay_first',   icon: '🧾', label: w('payFirst'),   desc: w('payFirstDesc') },
              { value: 'order_first', icon: '🍽️', label: w('orderFirst'), desc: w('orderFirstDesc') },
            ].map(opt => {
              const active = (settings['restaurant_order_mode'] ?? 'pay_first') === opt.value;
              return (
                <button key={opt.value} onClick={() => saveSetting('restaurant_order_mode', opt.value)}
                  className={`text-start p-4 rounded-xl border-2 transition-colors cursor-pointer ${active ? 'border-swift bg-swift/10' : 'border-gray-700 bg-gray-950 hover:border-gray-600'}`}>
                  <div className="text-2xl mb-2">{opt.icon}</div>
                  <div className={`text-sm font-bold mb-1 ${active ? 'text-swift-text' : 'text-white'}`}>
                    {opt.label}
                    {active && <span className="ms-2 text-xs bg-blue-500/20 text-blue-400 px-1.5 py-0.5 rounded-full">{c('active')}</span>}
                  </div>
                  <div className="text-xs text-gray-500 leading-relaxed">{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <h2 className="text-base font-bold text-white mb-4">{w('serviceConfig')}</h2>
          {[
            { key: 'enable_covers',            label: w('covers'),        hint: w('coversHint'),        type: 'toggle' },
            { key: 'enable_course_firing',      label: w('courses'),       hint: w('coursesHint'),       type: 'toggle' },
            { key: 'auto_print_kot',            label: w('autoKot'),       hint: w('autoKotHint'),       type: 'toggle' },
            { key: 'enable_split_bill',         label: w('splitBill'),     hint: w('splitBillHint'),     type: 'toggle' },
            { key: 'service_charge_pct',        label: w('serviceCharge'), hint: w('serviceChargeHint'), type: 'number' },
            { key: 'table_turnover_alert_mins', label: w('turnover'),      hint: w('turnoverHint'),      type: 'number' },
          ].map(setting => (
            <div key={setting.key} className="flex items-center justify-between py-3.5 border-b border-gray-800 last:border-0">
              <div>
                <div className="text-sm font-medium text-gray-200">{setting.label}</div>
                <div className="text-xs text-gray-500 mt-0.5">{setting.hint}</div>
              </div>
              {setting.type === 'toggle' ? (
                <Toggle checked={settings[setting.key] !== 'false'} onChange={v => saveSetting(setting.key, String(v))} />
              ) : (
                <input type="number" min={0}
                  className="w-20 bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none"
                  value={settings[setting.key] ?? '0'}
                  onChange={e => saveSetting(setting.key, e.target.value)}
                />
              )}
            </div>
          ))}

          {/* A620 (owner, 2026-11-01): "Keep off the kitchen ticket" and "Quick notes for orders" moved to Settings ›
              Devices and printers › Printers (KitchenTicketSettings.tsx). */}
          <p className="mt-6 text-xs text-gray-500" data-testid="kitchen-ticket-moved">
            {w('kitchenMoved')}{' '}
            <a href="/dashboard/settings/devices/printers" className="text-swift-text hover:underline">{w('printersLink')}</a>.
          </p>
        </div>
      )}

      {/* ── MENU PERIODS ── */}
      {tab === 'periods' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-1">{w('periods')}</h2>
          {/* A578: menus by time of day are built — the hours live on each menu (Menu › Menus › Hours), where the POS reads
              them. The four free-text period fields that stood here ("coming in a future update") were never read by any POS. */}
          <p className="text-sm text-gray-400 mb-3">
            {w('periods1')} <b className="text-gray-200">{w('menusPath')}</b> {w('periods2')}{' '}
            <b className="text-gray-200">{w('hours')}</b> {w('periods3')}
          </p>
          <a href="/dashboard/menus" data-testid="menu-periods-to-menus"
            className="inline-block bg-swift hover:bg-swift-light text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm">{w('setHours')}</a>
        </div>
      )}

      {/* ── EDIT TABLE MODAL ── */}
      {bulkOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">{w('addMultipleTitle')}</h3>
              <button onClick={() => setBulkOpen(false)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
            </div>
            <p className="text-sm text-gray-500">
              {w('addMultipleHint')}
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('howMany')}</label>
              <input
                type="number" min={1} max={100} value={bulkCount}
                onChange={e => setBulkCount(Number(e.target.value))}
                className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-swift"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button onClick={() => setBulkOpen(false)} className="flex-1 py-2.5 border border-gray-700 rounded-lg text-gray-400 text-sm hover:border-gray-600 transition-colors">{c('cancel')}</button>
              <button onClick={bulkCreate} disabled={saving} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-40 rounded-lg text-white text-sm font-bold transition-colors">
                {saving ? w('creating') : w('createN', { count: Math.max(1, Math.min(100, Math.floor(bulkCount || 0))) })}
              </button>
            </div>
          </div>
        </div>
      )}

      {editTable && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-base font-bold text-white">{editTable.id ? w('editTable', { name: editTable.name ?? '' }) : w('addTableTitle')}</h3>
              <button onClick={() => setEditTable(null)} className="w-7 h-7 bg-gray-800 hover:bg-gray-700 border-none rounded-md text-gray-400 text-sm cursor-pointer">✕</button>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('tableName')}</label>
              <input className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                placeholder={w('tableNameExample')}
                value={editTable.name ?? ''}
                onChange={e => setEditTable(p => ({ ...p!, name: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="mb-4">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('maxCovers')}</label>
                <input type="number" min={1} max={50}
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                  value={editTable.capacity ?? 4}
                  onChange={e => setEditTable(p => ({ ...p!, capacity: Number(e.target.value) }))} />
              </div>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('section')}</label>
                <input className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                  placeholder={w('sectionExample')}
                  value={editTable.zone ?? ''}
                  onChange={e => setEditTable(p => ({ ...p!, zone: e.target.value }))} />
              </div>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('shape')}</label>
              <div className="flex gap-2.5">
                {(['rect', 'circle'] as const).map(shape => (
                  <button key={shape} onClick={() => setEditTable(p => ({ ...p!, shape }))}
                    className={`flex-1 py-3 px-2 border-2 rounded-xl text-xs text-center cursor-pointer transition-colors ${
                      editTable.shape === shape ? 'border-swift bg-swift/10 text-swift-text' : 'border-gray-700 bg-gray-950 text-gray-500 hover:border-gray-600'
                    }`}>
                    <div className={`mx-auto mb-1.5 border-2 border-current ${shape === 'circle' ? 'w-6 h-6 rounded-full' : 'w-6 h-4 rounded'}`} />
                    {shape === 'rect' ? w('rectangle') : w('round')}
                  </button>
                ))}
              </div>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('displayOrder')}</label>
              <input type="number" min={0}
                className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none"
                value={editTable.sort_order ?? 0}
                onChange={e => setEditTable(p => ({ ...p!, sort_order: Number(e.target.value) }))} />
            </div>
            <div className="flex gap-2.5 mt-5">
              <button onClick={() => setEditTable(null)} className="flex-1 py-2.5 bg-transparent border border-gray-700 rounded-lg text-gray-400 text-sm cursor-pointer hover:border-gray-600 transition-colors">{c('cancel')}</button>
              <button onClick={saveTable} disabled={saving} className="flex-1 py-2.5 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 border-none rounded-lg text-white text-sm font-bold cursor-pointer transition-colors">
                {saving ? c('saving') : editTable.id ? c('saveChanges') : w('createTable')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
