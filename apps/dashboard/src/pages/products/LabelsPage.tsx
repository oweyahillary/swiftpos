/**
 * LabelsPage — A571: print barcode labels on any printer, any label size (Menu › Products › Print labels).
 *
 * Owner, 2026-10-22: "for now i cant tell what my clients will use as their printer or the label size can we do all?"
 *
 * Two ways out from the web, chosen at print time:
 *   - a LABEL PRINTER (or any printer) through its own driver: one label per page, the page the label's size
 *     (`@page { size: Wmm Hmm; margin: 0 }`), the bars an SVG — crisp at whatever DPI the driver prints;
 *   - an A4 / Letter STICKER SHEET (3×7, 3×8, 4×10, 5×13 or custom), starting at label N so a part-used sheet is used up.
 * "Save as PDF" in the browser's print window makes a PDF of either. The raw label languages (TSPL / ZPL) and the
 * receipt printer are the till's (Manager › Stock › Labels) — a browser cannot reach a printer without a driver.
 *
 * The layout and the bars are lib/labels.ts and lib/barcode.ts (copies of shared/, the till runs the same).
 * The price on a label is the item's price NOW — labels are reprinted when a price changes.
 *
 * A574 — every label carries a barcode (owner, 2026-10-22: "label should contain barcodes"). The barcode is no longer a
 * choice; chosen items without one are given one before printing: "N items have no barcode yet — generate them and
 * print?", then POST /api/products/barcodes/generate for exactly those items, the rows refreshed with the new codes, then
 * the print. Without menu.edit those items are left out and named ("ask a manager to generate barcodes for: …"), the
 * rest print. lib/labels.ts refuses a label without bars in any case. Barcode numbering (format, prefix, start number,
 * digits — owner: "i should also be able to set barcode start sequence, number of digits i need etc") is set here too.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link, Navigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useBusiness } from '../../context/BusinessContext';
import { businessTypeOf, FOOD_SERVICE_TYPES } from '@zaptill/core/businessTerms';   // A571: labels are a shop's, not food-service's
import { usePermissions } from '../../context/PermissionsContext';
import type { Product, Category } from '../../types';
import {
  encodeBarcode, isGeneratedCode, lacksBarcode, cleanBarcodeNumbering, numberingPreview, DEFAULT_BARCODE_NUMBERING,
  CODE128N_MIN_LENGTH, CODE128N_MAX_LENGTH, type BarcodeNumbering, type NumberingFormat,
} from '@zaptill/core/barcode';
import {
  cleanLabelSettings, DEFAULT_LABEL_SETTINGS, LABEL_SIZE_PRESETS, SHEET_PRESETS, labelSvg, labelsHtml, layoutLabels,
  sheetGrid, MAX_LABELS_PER_RUN, type LabelSettings, type LabelRow, type SheetPresetId,
} from '@zaptill/core/labels';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_LABELS_WORDS } from '@zaptill/core/words/office/catalogue/labels';
import { CATALOGUE_NUMBERING_WORDS } from '@zaptill/core/words/office/catalogue/numbering';   // the numbering in words (core/barcode)

/** Each numbering format's shown name (CATALOGUE_LABELS_WORDS keys). */
const FORMAT_LABEL = {
  EAN13: 'fmtEan13', EAN8: 'fmtEan8', UPCA: 'fmtUpca', CODE128N: 'fmtCode128',
} as const satisfies Record<NumberingFormat, string>;

/** A574: what a print run must do first — the chosen items without a barcode, and those whose code cannot be drawn. */
export function planPrint(picked: Product[]): { missing: Product[]; undrawable: Product[] } {
  return {
    missing: picked.filter((p) => lacksBarcode(p.barcode)),
    undrawable: picked.filter((p) => !lacksBarcode(p.barcode) && !encodeBarcode(p.barcode)),
  };
}

/** Print an HTML document from a hidden frame (the browser's own print window: any installed printer, or PDF). */
export function printHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  frame.srcdoc = html;
  frame.onload = () => {
    const w = frame.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}

const field = 'bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-swift';
const btn = 'bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-3 py-1.5 rounded-lg text-sm transition-colors disabled:opacity-40';

export default function LabelsPage() {
  const { business } = useBusiness();
  usePageLanguage();
  const w = useWords(CATALOGUE_LABELS_WORDS);
  const nw = useWords(CATALOGUE_NUMBERING_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [params] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<LabelSettings>(DEFAULT_LABEL_SETTINGS);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [since, setSince] = useState('');
  const [startAt, setStartAt] = useState(1);
  const [msg, setMsg] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [numbering, setNumbering] = useState<BarcodeNumbering>(DEFAULT_BARCODE_NUMBERING);
  const [numSaved, setNumSaved] = useState('');
  const [allCodes, setAllCodes] = useState<string[]>([]);
  const canGenerate = usePermissions().can('menu.edit');

  useEffect(() => {
    Promise.all([
      api.get<Product[]>('/api/products'),
      api.get<Category[]>('/api/categories').catch(() => [] as Category[]),
      api.get<LabelSettings>('/api/products/labels/settings').catch(() => DEFAULT_LABEL_SETTINGS),
      api.get<BarcodeNumbering>('/api/products/barcodes/settings').catch(() => DEFAULT_BARCODE_NUMBERING),
    ]).then(([p, c, s, n]) => {
      setProducts((p ?? []).filter((x) => x.status === 'active'));
      setAllCodes((p ?? []).map((x) => String(x.barcode ?? '')).filter(Boolean));
      setNumbering(cleanBarcodeNumbering(n));
      setCategories(c ?? []);
      setSettings(cleanLabelSettings(s));
      const ids = (params.get('ids') ?? '').split(',').filter(Boolean);
      if (ids.length) setQty(Object.fromEntries(ids.map((id) => [id, 1])));
    }).catch((e: any) => setMsg(e?.message ?? w('couldNotLoadProducts')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (patch: Partial<LabelSettings>) => { setSettings((s) => cleanLabelSettings({ ...s, ...patch })); setSaved(''); };
  const setSheet = (patch: Partial<LabelSettings['sheet']>) => set({ sheet: { ...settings.sheet, ...patch } });

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => (!category || p.category_id === category)
      && (!q || p.name.toLowerCase().includes(q) || String(p.barcode ?? '').includes(q)));
  }, [products, search, category]);
  const picked = useMemo(() => products.filter((p) => (qty[p.id] ?? 0) > 0), [products, qty]);
  const { missing, undrawable } = planPrint(picked);
  const toRows = (list: Product[]): LabelRow[] => list.map((p) => ({
    item: { name: p.name, price: Number(p.base_price), currency: business?.currency || 'KES', business: business?.name ?? '' },
    barcode: p.barcode ?? null, copies: qty[p.id] ?? 0,
  }));
  const rows = toRows(picked);
  const total = rows.reduce((s, r) => s + r.copies, 0);
  const numPreview = useMemo(() => numberingPreview(numbering, allCodes, nw), [numbering, allCodes, nw]);
  // A574: an item without a barcode is previewed with the next code it would get (an example) — never without bars.
  const sampleNeedsExample = !!picked[0] && !encodeBarcode(picked[0].barcode);
  const sample = useMemo(() => (rows.length
    ? layoutLabels([{ ...rows[0], barcode: sampleNeedsExample ? (numPreview.next[0] ?? '2000000000015') : rows[0].barcode, copies: 1 }], settings, encodeBarcode)[0] ?? null
    : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, picked[0]?.id, picked[0]?.barcode, picked[0]?.base_price, numPreview.next[0]]);
  const grid = sheetGrid(settings.sheet);

  const addAll = (list: Product[], n = 1) => setQty((q) => ({ ...q, ...Object.fromEntries(list.map((p) => [p.id, Math.max(q[p.id] ?? 0, n)])) }));
  const fromDelivery = async () => {
    if (!since) { setMsg(w('pickDeliveryDay')); return; }
    setMsg('');
    try {
      const got = await api.get<{ product_id: string; quantity: number }[]>(`/api/products/labels/restocked?since=${since}`);
      if (!got.length) { setMsg(w('nothingRestocked')); return; }
      setQty((q) => ({ ...q, ...Object.fromEntries(got.map((g) => [g.product_id, Math.ceil(g.quantity)])) }));
    } catch (e: any) { setMsg(e?.message ?? w('couldNotReadDeliveries')); }
  };
  const saveSettings = async () => {
    try { setSettings(cleanLabelSettings(await api.put<LabelSettings>('/api/products/labels/settings', settings))); setSaved(w('savedEveryPos')); }
    catch (e: any) { setSaved(e?.message ?? w('couldNotSave')); }
  };
  const setNum = (patch: Partial<BarcodeNumbering>) => { setNumbering((n) => cleanBarcodeNumbering({ ...n, ...patch })); setNumSaved(''); };
  const saveNumbering = async () => {
    try { setNumbering(cleanBarcodeNumbering(await api.put<BarcodeNumbering>('/api/products/barcodes/settings', numbering))); setNumSaved(w('numberingSavedWeb')); }
    catch (e: any) { setNumSaved(e?.message ?? w('couldNotSave')); }
  };
  /**
   * A574: never a label without bars. Items with no barcode get one first (asked, then generated for exactly those ids,
   * the rows refreshed with the codes the cloud gave); without menu.edit they are left out and named. An item whose
   * code cannot be drawn is left out and named. The rest print.
   */
  const print = async (mode: 'roll' | 'sheet') => {
    if (!total) { setMsg(w('chooseItems')); return; }
    const notes: string[] = [];
    let list = picked;
    if (missing.length) {
      if (!canGenerate) {
        notes.push(w('askManagerFor', { names: missing.map((p) => p.name).join(', ') }));
        list = list.filter((p) => !missing.includes(p));
      } else {
        const n = missing.length;
        if (!window.confirm(w('confirmGenerate', { count: n }))) return;
        setBusy(true);
        try {
          const r = await api.post<{ assigned: Array<{ id: string; barcode: string }>; kept: string[] }>('/api/products/barcodes/generate',
            { product_ids: missing.map((p) => p.id) });
          // The rows refreshed with the codes generated (and any typed meanwhile, which were kept): the products re-read.
          const fresh: Product[] | null = await api.get<Product[]>('/api/products').catch(() => null);
          const got = new Map<string, string>((r.assigned ?? []).map((a) => [a.id, a.barcode]));
          const next: Product[] = fresh ? fresh.filter((x) => x.status === 'active') : products.map((p) => (got.has(p.id) ? { ...p, barcode: got.get(p.id) ?? p.barcode } : p));
          setProducts(next);
          if (fresh) setAllCodes(fresh.map((x) => String(x.barcode ?? '')).filter(Boolean));
          else setAllCodes((c) => [...c, ...got.values()]);
          const byId = new Map(next.map((p) => [p.id, p]));
          list = list.map((p) => byId.get(p.id) ?? p);
          if (got.size) notes.push(w('barcodesGenerated', { count: got.size }));
        } catch (e: any) {
          notes.push(w('notPrintedError', { names: missing.map((p) => p.name).join(', '), error: e?.message ?? w('couldNotGenerate') }));
          list = list.filter((p) => !missing.includes(p));
        } finally { setBusy(false); }
      }
    }
    const skipped: string[] = [];
    const size = mode === 'sheet' ? { widthMm: grid.cells[0].w, heightMm: grid.cells[0].h } : {};
    const labels = layoutLabels(toRows(list), settings, encodeBarcode, { ...size, onSkip: (row, why) => skipped.push(`${row.item.name} (${why})`) });
    if (skipped.length) notes.push(w('notPrinted', { list: skipped.join('; ') }));
    setMsg(notes.join(' '));
    if (!labels.length) return;
    printHtml(labelsHtml(labels, { mode, sheet: settings.sheet, startAt, title: 'Labels' }));
  };

  // A571: a restaurant or café never labels goods — the sidebar, the search and the Products buttons already hide this
  // for food-service; if one reaches the page by an old link, send it back to the catalogue. A null/unknown type is not
  // treated as food here, so a shop is never bounced while its type is still loading (the same rule as the sidebar).
  const bizType = businessTypeOf(business?.type);
  if (bizType && FOOD_SERVICE_TYPES.includes(bizType)) return <Navigate to="/dashboard/products" replace />;

  return (
    <div className="p-4 sm:p-6 space-y-6" data-testid="labels-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{w('printLabels')}</h1>
          <p className="text-gray-400 text-sm mt-0.5">{w('pageIntro')} <Link to="/dashboard/products" className="text-swift-text hover:underline">{w('backToProducts')}</Link></p>
        </div>
      </div>

      <p className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-4 py-2">
        {w('priceToday')}
      </p>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* What to print */}
        <section className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
          <h2 className="text-white font-semibold">{w('whatToPrint')}</h2>
          <div className="flex flex-wrap gap-2">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={w('searchNameBarcode')} className={`${field} flex-1 min-w-[10rem]`} />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
              <option value="">{w('allCategories')}</option>
              {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <button className={btn} onClick={() => addAll(shown)}>{w('addAllShownN', { count: shown.length })}</button>
            <button className={btn} onClick={() => addAll(products.filter((p) => isGeneratedCode(p.barcode, numbering)))}>{w('addGenerated')}</button>
            <span className="text-xs text-gray-500">{w('deliverySince')}</span>
            <input type="date" value={since} onChange={(e) => setSince(e.target.value)} className={field} />
            <button className={btn} onClick={fromDelivery}>{w('addRestocked')}</button>
            <button className={btn} onClick={() => setQty({})}>{c('clear')}</button>
          </div>
          <div className="max-h-80 overflow-y-auto border border-gray-800 rounded-lg">
            <table className="w-full text-sm">
              <tbody>
                {shown.slice(0, 300).map((p) => (
                  <tr key={p.id} className="border-b border-gray-800/60">
                    <td className="px-3 py-1.5 text-gray-200">{p.name}</td>
                    <td className="px-3 py-1.5 font-mono text-xs text-gray-500" dir="ltr">{p.barcode || <span className="text-amber-400">{w('noBarcode')}</span>}</td>
                    <td className="px-3 py-1.5 text-end">
                      <input type="number" min={0} max={999} value={qty[p.id] ?? 0} aria-label={w('labelsOf', { name: p.name })}
                        onChange={(e) => setQty((q) => ({ ...q, [p.id]: Math.max(0, Math.min(999, Math.floor(Number(e.target.value) || 0))) }))}
                        className={`${field} w-20 text-end`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-gray-400">{w('itemsN', { count: picked.length })}, {w('labelsN', { count: total })}
            {total > MAX_LABELS_PER_RUN && <span className="text-amber-400">{w('onlyFirstN', { count: MAX_LABELS_PER_RUN })}</span>}</p>
          {missing.length > 0 && (
            <p className="text-sm text-amber-400" data-testid="labels-missing">{w('missingWeb', { count: missing.length })} {canGenerate
              ? w('generatedOnPrint') : w('askManagerOthers')}</p>
          )}
          {undrawable.length > 0 && (
            <p className="text-sm text-amber-400">{w('undrawable', { names: undrawable.map((p) => p.name).join(', ') })}
              {' '}{w('changeItOn')} <Link to="/dashboard/products" className="underline">{w('productsLink')}</Link> {w('page')}</p>
          )}
        </section>

        {/* The label */}
        <section className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
          <h2 className="text-white font-semibold">{w('theLabel')}</h2>
          <div className="flex flex-wrap gap-2 items-center" dir="ltr">
            <select className={field} aria-label={w('labelSize')}
              value={LABEL_SIZE_PRESETS.some((s) => s.widthMm === settings.widthMm && s.heightMm === settings.heightMm) ? `${settings.widthMm}x${settings.heightMm}` : 'custom'}
              onChange={(e) => { if (e.target.value !== 'custom') { const [w, h] = e.target.value.split('x').map(Number); set({ widthMm: w, heightMm: h }); } }}>
              {LABEL_SIZE_PRESETS.map((s) => <option key={`${s.widthMm}x${s.heightMm}`} value={`${s.widthMm}x${s.heightMm}`}>{s.widthMm} × {s.heightMm} {w('mm')}</option>)}
              <option value="custom">{w('customSize')}</option>
            </select>
            <input type="number" className={`${field} w-20`} aria-label={w('widthMm')} value={settings.widthMm} onChange={(e) => set({ widthMm: Number(e.target.value) })} />
            <span className="text-gray-500">×</span>
            <input type="number" className={`${field} w-20`} aria-label={w('heightMm')} value={settings.heightMm} onChange={(e) => set({ heightMm: Number(e.target.value) })} />
            <span className="text-gray-500 text-sm">{w('mm')}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-gray-300">
            {/* A574: no Barcode switch — every label carries one. */}
            {([['showName', w('itemName')], ['showPrice', c('price')], ['showDigits', w('digitsUnder')], ['showBusiness', w('businessName')]] as const).map(([k, label]) => (
              <label key={k} className="flex items-center gap-1.5"><input type="checkbox" checked={settings[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<LabelSettings>)} />{label}</label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 items-center text-sm text-gray-300">
            <span>{w('afterPrice')}</span>
            <input className={`${field} w-32`} placeholder={w('egPerKg')} value={settings.unitText} maxLength={20} onChange={(e) => set({ unitText: e.target.value })} />
            <span>{w('printer')}</span>
            <select className={field} value={settings.dpi} onChange={(e) => set({ dpi: Number(e.target.value) === 300 ? 300 : 203 })}>
              <option value={203}>{w('dpiMost')}</option><option value={300}>300 dpi</option>
            </select>
          </div>
          <div className="bg-white rounded-lg p-3 grid place-items-center min-h-[8rem]">
            {sample ? <div dangerouslySetInnerHTML={{ __html: labelSvg(sample) }} /> : <p className="text-gray-500 text-sm">{w('chooseItemPreview')}</p>}
          </div>
          {sampleNeedsExample && <p className="text-xs text-gray-400">{w('exampleCode', { name: picked[0]?.name ?? '' })}</p>}
          {sample?.warnings.map((x) => <p key={x} className="text-xs text-amber-400">{x}</p>)}
          <div className="flex items-center gap-3">
            <button className={btn} onClick={saveSettings}>{w('saveBusinessLabel')}</button>
            {saved && <span className="text-xs text-gray-400">{saved}</span>}
          </div>
        </section>
      </div>

      {/* A574: Barcode numbering — how new barcodes are made. */}
      <section className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3" data-testid="barcode-numbering">
        <h2 className="text-white font-semibold">{w('numbering')}</h2>
        <p className="text-xs text-gray-500">{w('numberingHelpWeb')}</p>
        <div className="flex flex-wrap gap-2 items-center text-sm text-gray-300">
          <select className={field} aria-label={w('barcodeFormat')} value={numbering.format} disabled={!canGenerate} onChange={(e) => setNum({ format: e.target.value as NumberingFormat })}>
            {(Object.keys(FORMAT_LABEL) as NumberingFormat[]).map((k) => <option key={k} value={k}>{w(FORMAT_LABEL[k])}</option>)}
          </select>
          <label className="flex items-center gap-1.5">{w('prefix')} <input dir="ltr" className={`${field} w-24 font-mono`} inputMode="numeric" aria-label={w('prefix')} value={numbering.prefix}
            disabled={!canGenerate} onChange={(e) => setNum({ prefix: e.target.value })} /></label>
          <label className="flex items-center gap-1.5">{w('startAt')} <input type="number" min={1} className={`${field} w-32`} aria-label={w('startNumber')} value={numbering.start}
            disabled={!canGenerate} onChange={(e) => setNum({ start: Number(e.target.value) })} /></label>
          {numbering.format === 'CODE128N' ? (
            <>
              <label className="flex items-center gap-1.5">{w('digits')} <input type="number" min={CODE128N_MIN_LENGTH} max={CODE128N_MAX_LENGTH} className={`${field} w-20`} aria-label={w('numberOfDigits')}
                value={numbering.length} disabled={!canGenerate} onChange={(e) => setNum({ length: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={numbering.checkDigit} disabled={!canGenerate}
                onChange={(e) => setNum({ checkDigit: e.target.checked })} />{w('addCheckDigit')}</label>
            </>
          ) : <span className="text-gray-500">{w('digitsFixedWeb', { count: numbering.length })}</span>}
        </div>
        <div className="text-xs space-y-0.5">
          <p className="text-gray-500" dir="ltr">{numPreview.describe}</p>
          <p className="text-gray-300">{w('next')} <span className="font-mono" dir="ltr">{numPreview.next.join(', ') || '—'}</span> · {w('codesLeft', { count: numPreview.remaining.toLocaleString('en') })}</p>
          {numPreview.exhausted && <p className="text-red-400">{w('rangeUsedUp')}</p>}
          {numPreview.warnings.map((x) => <p key={x} className="text-amber-400">{x}</p>)}
        </div>
        {canGenerate
          ? <div className="flex items-center gap-3"><button className={btn} onClick={saveNumbering}>{w('saveNumbering')}</button>{numSaved && <span className="text-xs text-gray-400">{numSaved}</span>}</div>
          : <p className="text-xs text-gray-500">{w('needsEditRight')}</p>}
      </section>

      {/* Print */}
      <section className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-4">
        <h2 className="text-white font-semibold">{w('printStep')}</h2>
        {msg && <p className="text-sm text-amber-400">{msg}</p>}
        <div className="grid md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-200">{w('onLabelPrinter')}</h3>
            <p className="text-xs text-gray-500">{w('rollHelp', { w: settings.widthMm, h: settings.heightMm })}</p>
            <button onClick={() => print('roll')} disabled={!total || busy} data-testid="print-roll"
              className="bg-swift hover:bg-swift-light text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-40">{w('printNLabels', { count: total })}</button>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-200">{w('onSheets')}</h3>
            <div className="flex flex-wrap gap-2 items-center text-sm text-gray-300">
              <select className={field} value={settings.sheet.preset} aria-label={w('sheetLayout')}
                onChange={(e) => { const id = e.target.value as SheetPresetId; set({ sheet: id === 'custom' ? { ...settings.sheet, preset: 'custom' } : { ...SHEET_PRESETS[id] } }); }}>
                <option value="3x7">{w('sheet3x7')}</option>
                <option value="3x8">{w('sheet3x8')}</option>
                <option value="4x10">{w('sheet4x10')}</option>
                <option value="5x13">{w('sheet5x13')}</option>
                <option value="custom">{w('custom')}</option>
              </select>
              <span>{w('startAtLabel')}</span>
              <input type="number" min={1} max={grid.cells.length} value={startAt} className={`${field} w-20`} aria-label={w('startAtLabelAria')}
                onChange={(e) => setStartAt(Math.max(1, Math.min(grid.cells.length, Math.floor(Number(e.target.value) || 1))))} />
            </div>
            {settings.sheet.preset === 'custom' && (
              <div className="flex flex-wrap gap-2 items-center text-xs text-gray-400">
                <select className={field} value={settings.sheet.paper} onChange={(e) => setSheet({ paper: e.target.value === 'Letter' ? 'Letter' : 'A4' })}>
                  <option value="A4">A4</option><option value="Letter">{w('paperLetter')}</option>
                </select>
                {([['cols', w('columns')], ['rows', w('rows')], ['marginTopMm', w('topMargin')], ['marginLeftMm', w('sideMargin')], ['gapXMm', w('gapAcross')], ['gapYMm', w('gapDown')]] as const).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-1">{label}
                    <input type="number" className={`${field} w-16`} value={settings.sheet[k]} onChange={(e) => setSheet({ [k]: Number(e.target.value) } as Partial<LabelSettings['sheet']>)} />
                  </label>
                ))}
              </div>
            )}
            <p className="text-xs text-gray-500">{w('eachLabel', { w: grid.cells[0]?.w ?? 0, h: grid.cells[0]?.h ?? 0, count: grid.cells.length })}{!grid.fits && <span className="text-amber-400">{w('runsOff')}</span>}.
              {' '}{w('actualSize')}</p>
            <button onClick={() => print('sheet')} disabled={!total || busy} data-testid="print-sheet"
              className="bg-swift hover:bg-swift-light text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-40">{w('printOnSheets')}</button>
          </div>
        </div>
        <p className="text-xs text-gray-500">{w('rawHelpWeb')}</p>
      </section>
    </div>
  );
}
