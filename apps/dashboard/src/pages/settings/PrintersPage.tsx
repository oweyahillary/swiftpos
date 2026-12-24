/**
 * PrintersPage — Station-based printer setup
 *
 * Two sections:
 *  1. Full-order printers (Receipt, Master KOT, Dispatcher) — no category filter
 *  2. Station printers (Kitchen, Beverages, custom) — user picks categories
 */

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';
import { useBranch } from '../../context/BranchContext';
import {
  getQZStatus, connectQZ, getQZPrinters,
  onQZStatusChange, type QZStatus, testPrint, getPrintToken, setPrintToken,
} from '../../lib/localPrintServer';
import { usePrinterSettings } from '../../hooks/usePrinterSettings';
import type { BranchPrinter } from '../../lib/printKOT';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import { useBusiness } from '../../context/BusinessContext';
import { foodAreas } from '@zaptill/core/businessTerms';
import { useTerm } from '../../lib/terminology';   // A573: "Catalogue → Categories" at a shop; no kitchen wording
import KitchenTicketSettings from './KitchenTicketSettings';   // A620
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETTINGS_PRINTERS_WORDS } from '@zaptill/core/words/office/settings/printers';

type PrinterWord = keyof typeof SETTINGS_PRINTERS_WORDS.en;

interface Category { id: string; name: string; }

/** The print server's own files, named as they are on disk. */
const PRINT_SERVER_FILES = { exe: 'SwiftPOS-PrintServer.exe', bat: 'install-startup.bat' } as const;

// ── Station definitions ────────────────────────────────────────────────────────

type FullOrderType = 'receipt' | 'kot' | 'expeditor';
type StationType   = 'kitchen' | 'bar';

interface FullOrderSlot {
  type:  FullOrderType;
  icon:  string;
  label: string;   // the English name the printer is saved under (the cloud's printers.name)
  word:  PrinterWord;
  desc:  PrinterWord;
}

const FULL_ORDER_SLOTS: FullOrderSlot[] = [
  { type: 'receipt',   icon: '🧾', label: 'Customer Receipt', word: 'receiptLabel',  desc: 'receiptDesc' },
  { type: 'kot',       icon: '📋', label: 'Master KOT',       word: 'kotLabel',      desc: 'kotDesc' },
  { type: 'expeditor', icon: '🚀', label: 'Dispatcher',       word: 'dispatchLabel', desc: 'dispatchDesc' },
];

// A573: a shop has no kitchen — the "kitchen" station type (the value is unchanged) reads as a neutral prep/pick
// station, and the examples drop the food references.
const stationTypes = (food: boolean): { type: StationType; icon: string; label: PrinterWord; hint: PrinterWord }[] =>
  food
    ? [
        { type: 'kitchen', icon: '👨‍🍳', label: 'kitchen',   hint: 'kitchenHint' },
        { type: 'bar',     icon: '☕',  label: 'beverages', hint: 'beveragesHintFood' },
      ]
    : [
        { type: 'kitchen', icon: '📦', label: 'prep',      hint: 'prepHint' },
        { type: 'bar',     icon: '🧃', label: 'beverages', hint: 'beveragesHintShop' },
      ];

// ── Helpers ───────────────────────────────────────────────────────────────────

function QZStatus({ status }: { status: QZStatus }) {
  const w = useWords(SETTINGS_PRINTERS_WORDS);
  const map: Record<QZStatus, { label: PrinterWord; cls: string }> = {
    connected:    { label: 'qzConnected', cls: 'text-green-400 bg-green-500/10 border-green-500/20' },
    connecting:   { label: 'qzConnecting', cls: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
    disconnected: { label: 'qzOffline', cls: 'text-gray-400 bg-gray-800 border-gray-700' },
    unavailable:  { label: 'qzNotFound', cls: 'text-gray-500 bg-gray-800 border-gray-700' },
  };
  const { label, cls } = map[status];
  return <span className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${cls}`}>{w(label)}</span>;
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button onClick={onChange}
      className={`relative w-10 h-5 rounded-full transition-colors flex-shrink-0 ${checked ? 'bg-swift-strong' : 'bg-gray-700'}`}>
      <span className={`absolute top-0.5 start-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${checked ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
    </button>
  );
}

// ── Hardware form (shared between full-order and station modals) ───────────────

interface HardwareForm {
  printer_name:    string;
  paper_width:     58 | 80;
  connection_type: 'qz' | 'browser';
  enabled:         boolean;
  is_default_receipt: boolean;
}

const DEFAULT_HW: HardwareForm = {
  printer_name: '', paper_width: 80,
  connection_type: 'browser', enabled: true, is_default_receipt: false,
};

function HardwareFields({
  form, setForm, qzStatus, qzPrinters, showDefaultReceipt,
}: {
  form: HardwareForm;
  setForm: (fn: (f: HardwareForm) => HardwareForm) => void;
  qzStatus: QZStatus;
  qzPrinters: string[];
  showDefaultReceipt?: boolean;
}) {
  const w = useWords(SETTINGS_PRINTERS_WORDS);
  return (
    <div className="space-y-4">
      {/* Paper width */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('paperWidth')}</label>
        <div className="flex rounded-lg overflow-hidden border border-gray-700">
          {([58, 80] as const).map(width => (
            <button key={width} onClick={() => setForm(f => ({ ...f, paper_width: width }))}
              className={`flex-1 py-2 text-sm font-medium transition-colors ${form.paper_width === width ? 'bg-swift text-black' : 'bg-gray-800 text-gray-400 hover:text-white'}`}>
              {w('mm', { width })}
            </button>
          ))}
        </div>
      </div>

      {/* Connection type */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('printMethod')}</label>
        <div className="flex rounded-lg overflow-hidden border border-gray-700">
          {(['browser', 'qz'] as const).map(ct => (
            <button key={ct} onClick={() => setForm(f => ({ ...f, connection_type: ct }))}
              className={`flex-1 py-2 text-sm font-medium transition-colors ${form.connection_type === ct ? 'bg-swift text-black' : 'bg-gray-800 text-gray-400 hover:text-white'}`}>
              {ct === 'qz' ? w('printServer') : w('browserDialog')}
            </button>
          ))}
        </div>
        {form.connection_type === 'qz' && qzStatus !== 'connected' && (
          <p className="text-amber-400 text-xs mt-1">{w('serverNotRunning')}</p>
        )}
      </div>

      {/* OS printer name */}
      <div>
        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
          {w('osPrinterName')}
          {form.connection_type === 'qz' && <span className="text-red-400 ms-1 normal-case font-normal">{w('requiredForServer')}</span>}
        </label>
        {qzStatus === 'connected' && qzPrinters.length > 0 ? (
          <select value={form.printer_name} onChange={e => setForm(f => ({ ...f, printer_name: e.target.value }))}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-swift">
            <option value="">{w('selectPrinter')}</option>
            {qzPrinters.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        ) : (
          <input type="text" placeholder={w('printerExample')} dir="ltr"
            value={form.printer_name} onChange={e => setForm(f => ({ ...f, printer_name: e.target.value }))}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm font-mono placeholder-gray-600 focus:outline-none focus:border-swift" />
        )}
        <p className="text-gray-600 text-xs mt-1">
          {qzStatus === 'connected' ? w('detected') : w('mustMatch')}
        </p>
      </div>

      {/* Default receipt */}
      {showDefaultReceipt && (
        <div className="flex items-center justify-between py-1">
          <div>
            <p className="text-gray-300 text-sm">{w('defaultReceipt')}</p>
            <p className="text-gray-500 text-xs">{w('defaultReceiptNote')}</p>
          </div>
          <Toggle checked={form.is_default_receipt} onChange={() => setForm(f => ({ ...f, is_default_receipt: !f.is_default_receipt }))} />
        </div>
      )}

      {/* Enabled */}
      <div className="flex items-center justify-between py-1">
        <p className="text-gray-300 text-sm">{w('printerEnabled')}</p>
        <Toggle checked={form.enabled} onChange={() => setForm(f => ({ ...f, enabled: !f.enabled }))} />
      </div>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function PrintersPage({ branchId: propBranchId, branchName }: { branchId?: string; branchName?: string } = {}) {
  usePageLanguage();
  const w = useWords(SETTINGS_PRINTERS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const { activeBranchId, branches: contextBranches } = useBranch();
  const kitchenTicket = foodAreas(useBusiness().business?.type).tables;   // A620: where Restaurant setup showed it (a business with tables)
  const { isFood, terms } = useTerm();   // A573: a shop has no kitchen; "Catalogue → Categories"
  const STATION_TYPES = stationTypes(isFood);

  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const [printers, setPrinters]     = useState<BranchPrinter[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading]       = useState(true);
  const [qzStatus, setQzStatus]     = useState<QZStatus>(getQZStatus());
  const [qzPrinters, setQzPrinters] = useState<string[]>([]);
  const { settings: rxSettings, save: saveRxSettings } = usePrinterSettings();
  const [pairToken, setPairToken] = useState(getPrintToken());
  const [toast, setToast]           = useState('');

  // Full-order printer modal
  const [foModal, setFoModal]   = useState<FullOrderSlot | null>(null);
  const [foEditId, setFoEditId] = useState<string | null>(null);
  const [foHw, setFoHw]         = useState<HardwareForm>(DEFAULT_HW);

  // Station printer modal
  const [stModal, setStModal]     = useState(false);
  const [stEditId, setStEditId]   = useState<string | null>(null);
  const [stType, setStType]       = useState<StationType>('kitchen');
  const [stName, setStName]       = useState('');
  const [stCats, setStCats]       = useState<string[]>([]);
  const [stHw, setStHw]           = useState<HardwareForm>(DEFAULT_HW);
  const [stCustomLabel, setStCustomLabel] = useState('');

  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState('');
  // A518: a refused or failed load is said (the page read as "no printers" and the rejection went nowhere).
  const [loadError, setLoadError]   = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<BranchPrinter | null>(null);

  // ── Derived ──────────────────────────────────────────────────────────────────

  const branchId = propBranchId ?? activeBranchId ?? contextBranches[0]?.id ?? '';
  void branchName; // (name comes from the page chrome; kept for callers that pass it)

  // ── Load ─────────────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      const [pd, cd] = await Promise.all([
        api.get<BranchPrinter[]>(`/api/printers?branch_id=${branchId}`),
        api.get<Category[]>('/api/categories'),
      ]);
      setPrinters(pd ?? []);
      setCategories(cd ?? []);
      setLoadError('');
    } catch (e) {
      setLoadError((e as Error)?.message || w('couldNotLoad'));
    } finally { setLoading(false); }
  }, [branchId, w]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => onQZStatusChange(setQzStatus), []);
  useEffect(() => {
    if (qzStatus === 'connected') getQZPrinters().then(setQzPrinters);
  }, [qzStatus]);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3000); }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  function printerOfType(type: BranchPrinter['type']): BranchPrinter | undefined {
    return printers.find(p => p.type === type);
  }

  function stationPrinters(): BranchPrinter[] {
    return printers.filter(p => p.type === 'kitchen' || p.type === 'bar');
  }

  function catName(id: string) {
    return categories.find(c => c.id === id)?.name ?? id;
  }

  // ── Full-order modal ──────────────────────────────────────────────────────────

  function openFoModal(slot: FullOrderSlot) {
    const existing = printerOfType(slot.type);
    setFoEditId(existing?.id ?? null);
    setFoHw(existing ? {
      printer_name:       existing.printer_name ?? '',
      paper_width:        existing.paper_width,
      connection_type:    existing.connection_type,
      enabled:            existing.enabled,
      is_default_receipt: existing.is_default_receipt,
    } : DEFAULT_HW);
    setFoModal(slot);
    setError('');
  }

  async function saveFo() {
    if (!foModal) return;
    setSaving(true); setError('');
    try {
      const payload = {
        name:               foModal.label,
        type:               foModal.type,
        category_ids:       [],
        branch_id:          branchId,
        printer_name:       foHw.printer_name || null,
        paper_width:        foHw.paper_width,
        connection_type:    foHw.connection_type,
        enabled:            foHw.enabled,
        is_default_receipt: foHw.is_default_receipt,
      };
      if (foEditId) {
        await api.patch(`/api/printers/${foEditId}`, payload);
      } else {
        await api.post('/api/printers', payload);
      }
      showToast(w('printerSaved'));
      setFoModal(null);
      load();
    } catch (e: any) { setError(e.message ?? w('saveFailed')); }
    finally { setSaving(false); }
  }

  // ── Station modal ──────────────────────────────────────────────────────────

  function openAddStation() {
    setStEditId(null);
    setStType('kitchen');
    setStName(w(STATION_TYPES[0].label));   // a starting name the owner may change (saved as typed)
    setStCats([]);
    setStHw(DEFAULT_HW);
    setStCustomLabel('');
    setError('');
    setStModal(true);
  }

  function openEditStation(p: BranchPrinter) {
    setStEditId(p.id);
    setStType(p.type as StationType);
    setStName(p.name);
    setStCats(p.category_ids ?? []);
    setStHw({
      printer_name:       p.printer_name ?? '',
      paper_width:        p.paper_width,
      connection_type:    p.connection_type,
      enabled:            p.enabled,
      is_default_receipt: false,
    });
    setStCustomLabel('');
    setError('');
    setStModal(true);
  }

  async function saveSt() {
    if (!stName.trim()) { setError(w('nameRequired')); return; }
    setSaving(true); setError('');
    try {
      const payload = {
        name:            stName,
        type:            stType,
        category_ids:    stCats,
        branch_id:       branchId,
        printer_name:    stHw.printer_name || null,
        paper_width:     stHw.paper_width,
        connection_type: stHw.connection_type,
        enabled:         stHw.enabled,
        is_default_receipt: false,
      };
      if (stEditId) {
        await api.patch(`/api/printers/${stEditId}`, payload);
      } else {
        await api.post('/api/printers', payload);
      }
      showToast(w('stationSaved'));
      setStModal(false);
      load();
    } catch (e: any) { setError(e.message ?? w('saveFailed')); }
    finally { setSaving(false); }
  }

  function toggleCat(id: string) {
    setStCats(prev => prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]);
  }

  // ── Delete ────────────────────────────────────────────────────────────────────

  async function deletePrinter(p: BranchPrinter) {
    try {
      await api.delete(`/api/printers/${p.id}`);
      setDeleteConfirm(null);
      load();
      showToast(w('printerRemoved'));
    } catch (e: any) { setError(e.message ?? w('deleteFailed')); }
  }

  // ── Render ────────────────────────────────────────────────────────────────────

  const stations = stationPrinters();

  if (!branchId) {
    return (
      <div className="p-6 text-center text-gray-500">
        {w('selectBranch')}
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl space-y-8">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 end-6 start-4 sm:start-auto bg-green-500 text-white px-5 py-2.5 rounded-lg font-semibold z-50 shadow-lg">{toast}</div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">{w('title')}</h1>
          <p className="text-sm text-gray-500 mt-1">{isFood ? w('subtitleFood') : w('subtitleShop')}</p>
        </div>
        <div className="flex items-center gap-3">
          <QZStatus status={qzStatus} />
          {qzStatus === 'disconnected' && (
            <button onClick={() => connectQZ()}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-medium rounded-lg transition-colors">
              {w('reconnect')}
            </button>
          )}
        </div>
      </div>

      {/* Print server banner */}
      {qzStatus === 'unavailable' && (
        <div className="bg-blue-500/5 border border-blue-500/20 rounded-xl p-4 flex gap-3">
          <span className="text-xl flex-shrink-0">🖨️</span>
          <div>
            <p className="text-blue-300 text-sm font-medium">{w('enableSilent')}</p>
            <p className="text-blue-400/60 text-xs mt-0.5">
              {w('installNote', { exe: '\u0001', bat: '\u0002' }).split(/([\u0001\u0002])/).map((piece, i) =>
                piece === '\u0001' ? <span key={i} dir="ltr" className="font-mono text-blue-300">{PRINT_SERVER_FILES.exe}</span>
                : piece === '\u0002' ? <span key={i} dir="ltr" className="font-mono text-blue-300">{PRINT_SERVER_FILES.bat}</span>
                : <span key={i}>{piece}</span>)}
            </p>
          </div>
        </div>
      )}

      {/* A235: pair this till with the print server for silent web receipts */}
      {qzStatus === 'connected' && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
          <div>
            <p className="text-white text-sm font-medium">{w('silentTitle')}</p>
            <p className="text-gray-500 text-xs mt-0.5">
              {w('silentNote')}
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{w('pairingToken')} <span className="normal-case text-gray-600">{w('optional')}</span></label>
              <input
                type="password" value={pairToken}
                onChange={e => { setPairToken(e.target.value); setPrintToken(e.target.value); }}
                placeholder={w('tokenPlaceholder')} dir="ltr"
                className="bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm font-mono focus:outline-none focus:border-swift" />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{w('receiptPrinter')}</label>
              {qzPrinters.length > 0 ? (
                <select
                  value={rxSettings.receiptPrinterName ?? ''}
                  onChange={e => saveRxSettings({ receiptPrinterName: e.target.value })}
                  className="bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-swift">
                  <option value="">{w('browserNoSilent')}</option>
                  {qzPrinters.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input
                  type="text" value={rxSettings.receiptPrinterName ?? ''}
                  onChange={e => saveRxSettings({ receiptPrinterName: e.target.value })}
                  placeholder={w('windowsName')} dir="ltr"
                  className="bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-swift" />
              )}
            </div>
          </div>
          {rxSettings.receiptPrinterName && (
            <button
              onClick={async () => { try { await testPrint(rxSettings.receiptPrinterName!, rxSettings.paperWidth); showToast(w('testSent')); } catch (e: any) { showToast(e?.message ?? w('testFailed')); } }}
              className="text-xs font-medium px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors">
              {w('sendTest')}
            </button>
          )}
        </div>
      )}

      {loadError && <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2" role="alert" data-testid="printers-load-error">{loadError}</p>}
      {loading ? (
        <div className="text-center text-gray-500 text-sm py-12">{w('loading')}</div>
      ) : (
        <>
          {/* ── Section 1: Full-order printers ── */}
          <div>
            <div className="mb-3">
              <h2 className="text-base font-bold text-white">{w('fullOrder')}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{w('fullOrderNote')}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {FULL_ORDER_SLOTS.map(slot => {
                const existing = printerOfType(slot.type);
                return (
                  <div
                    key={slot.type}
                    className={`rounded-xl border p-4 cursor-pointer transition-all hover:border-gray-600 ${
                      existing
                        ? existing.enabled
                          ? 'border-green-500/40 bg-green-500/5'
                          : 'border-gray-700 bg-gray-900 opacity-60'
                        : 'border-dashed border-gray-700 bg-gray-900/50 hover:bg-gray-900'
                    }`}
                    onClick={() => openFoModal(slot)}
                  >
                    <div className="text-2xl mb-2">{slot.icon}</div>
                    <div className="text-sm font-bold text-white mb-0.5">{w(slot.word)}</div>
                    <div className="text-xs text-gray-500 leading-relaxed mb-3">{w(slot.desc)}</div>

                    {existing ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${existing.enabled ? 'bg-green-400' : 'bg-gray-600'}`} />
                          <span className="text-xs text-gray-400 truncate">{existing.printer_name || w('browserDialogPlain')}</span>
                        </div>
                        <div className="text-xs text-gray-600">{w('mm', { width: existing.paper_width })} · {existing.connection_type === 'qz' ? w('printServerPlain') : w('browser')}</div>
                        <div className="text-xs text-swift-text mt-1">{w('clickToEdit')}</div>
                      </div>
                    ) : (
                      <div className="text-xs text-gray-600">{w('notConfigured')}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── Section 2: Station printers ── */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-white">{w('stationPrinters')}</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {w('stationNote')}
                </p>
              </div>
              <button
                onClick={openAddStation}
                className="px-4 py-2 bg-swift-strong hover:bg-swift-deep text-white text-sm font-bold rounded-lg transition-colors"
              >
                {w('addStation')}
              </button>
            </div>

            {stations.length === 0 ? (
              <div className="border border-dashed border-gray-700 rounded-xl py-10 text-center">
                <div className="text-3xl mb-2">🖨️</div>
                <p className="text-sm text-gray-500">{w('noStations')}</p>
                <p className="text-xs text-gray-600 mt-1">{isFood ? w('noStationsFood') : w('noStationsShop')}</p>
                <button onClick={openAddStation} className="mt-4 text-xs text-swift-text hover:text-swift-text-hover transition-colors">{w('addFirst')}</button>
              </div>
            ) : (
              <div className="space-y-3">
                {stations.map(p => {
                  const stInfo = STATION_TYPES.find(s => s.type === p.type);
                  return (
                    <div key={p.id} className={`bg-gray-900 border rounded-xl p-4 ${p.enabled ? 'border-gray-800' : 'border-gray-800/50 opacity-60'}`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <span className="text-2xl flex-shrink-0">{stInfo?.icon ?? '🖨️'}</span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-white font-semibold">{p.name}</span>
                              <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-400">
                                {stInfo ? w(stInfo.label) : p.type}
                              </span>
                              {!p.enabled && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-600">{w('disabled')}</span>
                              )}
                            </div>

                            {/* Category pills */}
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {p.category_ids.length === 0 ? (
                                <span className="text-xs text-amber-400/80 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                                  {w('noCategories')}
                                </span>
                              ) : p.category_ids.map(id => (
                                <span key={id} className="text-xs bg-blue-500/10 text-blue-400 border border-blue-500/20 px-2 py-0.5 rounded-full">
                                  {catName(id)}
                                </span>
                              ))}
                            </div>

                            <div className="flex items-center gap-3 mt-2">
                              <span className="text-xs text-gray-600">{w('mm', { width: p.paper_width })}</span>
                              <span className="text-xs text-gray-600">{p.connection_type === 'qz' ? w('printServer') : w('browserIcon')}</span>
                              {p.printer_name && <span className="text-xs text-gray-600 font-mono truncate" dir="ltr">{p.printer_name}</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {p.connection_type === 'qz' && p.printer_name && qzStatus === 'connected' && (
                            <button
                              onClick={async () => {
                                try { await testPrint(p.printer_name!, p.paper_width); showToast(w('testSentTo', { name: p.name })); }
                                catch (e: any) { showToast(w('testFailedWhy', { reason: e.message })); }
                              }}
                              className="text-xs text-gray-500 hover:text-amber-400 px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                            >{w('test')}</button>
                          )}
                          <button onClick={() => openEditStation(p)}
                            className="text-xs text-gray-500 hover:text-white px-2 py-1 rounded hover:bg-gray-800 transition-colors">{c('edit')}</button>
                          <button onClick={() => showConfirm({
              title: w('removeTitle', { name: p.name }),
              message: w('removeMessage'),
              intent: 'warning',
              confirmLabel: c('remove'),
              onConfirm: () => deletePrinter(p),
            })}
                            className="text-xs text-gray-500 hover:text-red-400 px-2 py-1 rounded hover:bg-gray-800 transition-colors">{c('remove')}</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Full-order modal ──────────────────────────────────────────────────── */}
      {foModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-gray-800 flex-shrink-0 flex items-center gap-3">
              <span className="text-2xl">{foModal.icon}</span>
              <div>
                <h2 className="text-white font-bold">{w(foModal.word)}</h2>
                <p className="text-xs text-gray-500">{w(foModal.desc)}</p>
              </div>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-5">
              <div className="mb-5 bg-green-500/5 border border-green-500/20 rounded-lg px-4 py-2.5">
                <p className="text-xs text-green-400">{w('printsAll')}</p>
              </div>
              <HardwareFields
                form={foHw} setForm={setFoHw}
                qzStatus={qzStatus} qzPrinters={qzPrinters}
                showDefaultReceipt={foModal.type === 'receipt'}
              />
              {error && <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 mt-4">{error}</p>}
            </div>

            <div className="px-6 py-4 border-t border-gray-800 flex justify-between items-center flex-shrink-0">
              {foEditId ? (
                <button onClick={() => { setDeleteConfirm(printerOfType(foModal.type)!); setFoModal(null); }}
                  className="text-xs text-red-400 hover:text-red-300 transition-colors">{w('removePrinter')}</button>
              ) : <div />}
              <div className="flex gap-3">
                <button onClick={() => setFoModal(null)} className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors">{c('cancel')}</button>
                <button onClick={saveFo} disabled={saving}
                  className="px-5 py-2 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 text-white text-sm font-bold rounded-lg transition-colors">
                  {saving ? c('saving') : foEditId ? w('saveChanges') : w('addPrinter')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Station modal ─────────────────────────────────────────────────────── */}
      {stModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-gray-800 flex-shrink-0">
              <h2 className="text-white font-bold">{stEditId ? w('editStation', { name: stName }) : w('addStationPrinter')}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{w('chooseCategories')}</p>
            </div>

            <div className="overflow-y-auto flex-1 px-6 py-5 space-y-5">
              {/* Station type */}
              {!stEditId && (
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{w('stationType')}</label>
                  <div className="grid grid-cols-2 gap-2">
                    {STATION_TYPES.map(st => (
                      <button key={st.type}
                        onClick={() => {
                          setStType(st.type);
                          setStName(stCustomLabel || w(st.label));
                        }}
                        className={`flex items-center gap-2.5 p-3 rounded-xl border text-start transition-colors ${
                          stType === st.type
                            ? 'border-swift bg-swift/10'
                            : 'border-gray-700 bg-gray-800 hover:border-gray-600'
                        }`}>
                        <span className="text-xl">{st.icon}</span>
                        <div>
                          <p className={`text-sm font-semibold ${stType === st.type ? 'text-swift-text' : 'text-white'}`}>{w(st.label)}</p>
                          <p className="text-xs text-gray-500">{w(st.hint)}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Station name */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">{w('stationName')}</label>
                <input type="text" placeholder={isFood ? w('nameExampleFood') : w('nameExampleShop')}
                  value={stName} onChange={e => setStName(e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-swift" />
              </div>

              {/* Category selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
                  {w('categoriesHere')}
                </label>
                {categories.length === 0 ? (
                  <p className="text-xs text-gray-500">{w('noCategoriesFound', { group: terms.catalogueGroup })}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {categories.map(cat => (
                      <button key={cat.id} onClick={() => toggleCat(cat.id)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                          stCats.includes(cat.id)
                            ? 'bg-swift/15 border-swift text-swift-text'
                            : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-gray-500'
                        }`}>
                        {cat.name}
                      </button>
                    ))}
                  </div>
                )}
                {stCats.length === 0 && (
                  <p className="text-xs text-amber-400/80 mt-2">
                    {w('selectOne')}
                  </p>
                )}
                {stCats.length > 0 && (
                  <p className="text-xs text-green-400/80 mt-2">
                    {w('itemsFrom', { count: stCats.length })}
                  </p>
                )}
              </div>

              {/* Hardware */}
              <div className="border-t border-gray-800 pt-5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">{w('hardware')}</p>
                <HardwareFields
                  form={stHw} setForm={setStHw}
                  qzStatus={qzStatus} qzPrinters={qzPrinters}
                />
              </div>

              {error && <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>}
            </div>

            <div className="px-6 py-4 border-t border-gray-800 flex justify-end gap-3 flex-shrink-0">
              <button onClick={() => setStModal(false)} className="px-4 py-2 text-gray-400 hover:text-white text-sm transition-colors">{c('cancel')}</button>
              <button onClick={saveSt} disabled={saving}
                className="px-5 py-2 bg-swift-strong hover:bg-swift-deep disabled:opacity-50 text-white text-sm font-bold rounded-lg transition-colors">
                {saving ? c('saving') : stEditId ? w('saveChanges') : w('addStationButton')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A620 (owner, 2026-11-01): what goes on the kitchen ticket — moved here from Restaurant setup. The whole business's. */}
      {kitchenTicket && (
        <section>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">{w('kitchenTicket')}</p>
          <KitchenTicketSettings />
        </section>
      )}

      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
