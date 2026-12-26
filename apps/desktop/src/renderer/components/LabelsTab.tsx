/**
 * LabelsTab — A571: barcode labels on the till (Manager › Stock › Labels), on any printer and any label size.
 *
 * Owner, 2026-10-22: "for now i cant tell what my clients will use as their printer or the label size can we do all?"
 *
 * Pick the items (search, a category, every generated code) and how many of each; the label (size, what is on it — the
 * business's, shared with the web's Print labels page); then print, the way chosen at print time:
 *   - Windows driver: any printer Windows knows (a label printer with its driver, or an office printer);
 *   - TSPL: TSC and most Xprinter label printers, no driver — by its IP (port 9100) or the USB printer, raw;
 *   - ZPL: Zebra, no driver — the same way;
 *   - Receipt printer: a barcode slip on the till roll (GS k or the bars as an image).
 * The items and prices are this till's own (offline too); the price is today's — reprint when a price changes.
 * Main does the printing (main/ipc/labels.ts); the preview here is the same layout (shared/labels.ts).
 *
 * A574 — every label carries a barcode (owner, 2026-10-22: "label should contain barcodes"): the barcode is no longer a
 * choice. Items chosen without one are given one when you print — "N items have no barcode yet — generate them and
 * print?" — through the cloud with your own sign-in (menu.edit); offline, or without that right, they are left out and
 * named, the rest print. Barcode numbering (format, prefix, start number, digits — owner: "i should also be able to set
 * barcode start sequence, number of digits i need etc") is set here too, with the next codes shown.
 */
import { useEffect, useMemo, useState } from 'react';
import { posApi, type LabelSetup, type LabelPrinter, type LabelPath } from '../lib/posApi';
import {
  encodeBarcode, isGeneratedCode, lacksBarcode, cleanBarcodeNumbering, numberingPreview, CODE128N_MIN_LENGTH, CODE128N_MAX_LENGTH,
  type BarcodeNumbering, type NumberingFormat,
} from '@zaptill/core/barcode';
import { cleanLabelSettings, labelSvg, layoutLabel, LABEL_SIZE_PRESETS, type LabelSettings } from '@zaptill/core/labels';
import { businessTerms } from '@zaptill/core/businessTerms';   // A574: every business type in its own words
import { labelsIntro } from '../lib/labelsWords';   // what labels are for here, in this tab's words
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4: a manager tab in the person's office language
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_LABELS_WORDS } from '@zaptill/core/words/office/catalogue/labels';
import { CATALOGUE_NUMBERING_WORDS } from '@zaptill/core/words/office/catalogue/numbering';   // the numbering in words (core/barcode)
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

type LabelWord = keyof typeof CATALOGUE_LABELS_WORDS.en;
const FORMAT_LABEL = {
  EAN13: 'fmtEan13', EAN8: 'fmtEan8', UPCA: 'fmtUpca', CODE128N: 'fmtCode128',
} as const satisfies Record<NumberingFormat, LabelWord>;

const PATH_LABEL = {
  windows: 'pathWindows',
  tspl: 'pathTspl',
  zpl: 'pathZpl',
  escpos: 'pathEscpos',
} as const satisfies Record<LabelPath, LabelWord>;
// What a label shows: [setting, word]
const SHOWS = [['showName', 'name'], ['showPrice', 'price'], ['showDigits', 'digitsUnder'], ['showBusiness', 'businessName']] as const;
const field = 'bg-gray-900 border border-gray-600 rounded-md px-2 py-1.5 text-white text-sm';
const btn = 'px-3 py-1.5 rounded-md bg-gray-700 hover:bg-gray-600 text-white text-sm disabled:opacity-40';

export default function LabelsTab() {
  usePageLanguage();
  const w = useWords(CATALOGUE_LABELS_WORDS);
  const nw = useWords(CATALOGUE_NUMBERING_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const termWords = useWords(TERMS_WORDS);
  const [setup, setSetup] = useState<LabelSetup | null>(null);
  const [settings, setSettings] = useState<LabelSettings | null>(null);
  const [printer, setPrinter] = useState<LabelPrinter | null>(null);
  const [windowsPrinters, setWindowsPrinters] = useState<string[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [numbering, setNumbering] = useState<BarcodeNumbering | null>(null);
  const [numMsg, setNumMsg] = useState('');

  useEffect(() => {
    posApi.labels.setup().then((s) => { setSetup(s); setSettings(cleanLabelSettings(s.settings)); setPrinter(s.printer); setNumbering(cleanBarcodeNumbering(s.numbering)); })
      .catch((e: any) => setMsg({ ok: false, text: e?.message ?? w('couldNotOpen') }));
    posApi.print.list().then((list) => setWindowsPrinters((list ?? []).map((p) => p.name))).catch(() => {});
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- w only reads words

  const products = setup?.products ?? [];
  const categories = useMemo(() => [...new Map(products.filter((p) => p.category_id).map((p) => [p.category_id as string, p.category ?? ''])).entries()], [products]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return products.filter((p) => (!category || p.category_id === category) && (!t || p.name.toLowerCase().includes(t) || (p.barcode ?? '').includes(t)));
  }, [products, q, category]);
  const picked = products.filter((p) => (qty[p.id] ?? 0) > 0);
  const total = picked.reduce((s, p) => s + (qty[p.id] ?? 0), 0);
  const first = picked[0] ?? shown[0];
  const numPreview = useMemo(() => (numbering ? numberingPreview(numbering, setup?.barcodes ?? products.map((p) => p.barcode), nw) : null), [numbering, setup, products, nw]);
  // A574: an item without a barcode is shown with the next code it would get (an example) — never a label without bars.
  const firstBars = first ? encodeBarcode(first.barcode) : null;
  const exampleBars = firstBars ?? encodeBarcode(numPreview?.next[0] ?? '2000000000015');
  const preview = settings && first && exampleBars ? layoutLabel(settings, { name: first.name, price: first.price, currency: setup?.business.currency, business: setup?.business.name },
    exampleBars) : null;
  const missing = picked.filter((p) => lacksBarcode(p.barcode));

  if (!setup || !settings || !printer || !numbering) return <div className="p-6 text-gray-300">{msg?.text ?? c('loading')}</div>;

  const set = (patch: Partial<LabelSettings>) => setSettings((s) => cleanLabelSettings({ ...s, ...patch }));
  const setP = (patch: Partial<LabelPrinter>) => setPrinter((p) => ({ ...(p as LabelPrinter), ...patch }));
  const addAll = (list: typeof products) => setQty((cur) => ({ ...cur, ...Object.fromEntries(list.map((p) => [p.id, Math.max(cur[p.id] ?? 0, 1)])) }));

  const save = async () => {
    setBusy(true);
    try {
      const r = await posApi.labels.save({ settings, printer });
      setMsg({ ok: true, text: r.cloud === 'saved' ? w('savedCloud')
        : r.cloud === 'offline' ? w('savedOffline')
        : w('savedLocalOnly') });
    } catch (e: any) { setMsg({ ok: false, text: e?.message ?? w('couldNotSaveDot') }); }
    finally { setBusy(false); }
  };
  const print = async () => {
    // A574: items with no barcode get one first — the person is asked; without menu.edit main leaves them out and says so.
    let generate = false;
    if (missing.length && setup.canGenerate) {
      const n = missing.length;
      if (!window.confirm(w('confirmGenerate', { count: n }))) return;
      generate = true;
    }
    setBusy(true); setMsg(null);
    try {
      await posApi.labels.save({ printer });
      const r = await posApi.labels.print({ items: picked.map((p) => ({ product_id: p.id, copies: qty[p.id] })), path: printer.path, settings, generate });
      const gen = r.generated ?? [];
      if (gen.length) {
        const got = new Map(gen.map((g) => [g.id, g.barcode]));
        setSetup((s) => (s ? { ...s, products: s.products.map((p) => (got.has(p.id) ? { ...p, barcode: got.get(p.id) ?? p.barcode } : p)),
          barcodes: [...s.barcodes, ...gen.map((g) => g.barcode)] } : s));
      }
      const made = gen.length ? ' ' + w('barcodesGenerated', { count: gen.length }) : '';
      setMsg(r.ok ? { ok: !r.skipped?.length, text: w('sentToPrinter', { count: r.labels }) + made + (r.warnings?.length ? ' ' + r.warnings.join('. ') + '.' : '') + (r.notice ? ' ' + r.notice : '') }
        : { ok: false, text: sayText(r.error) || w('didNotPrint') });
    } catch (e: any) { setMsg({ ok: false, text: e?.message ?? w('didNotPrint') }); }
    finally { setBusy(false); }
  };
  const setNum = (patch: Partial<BarcodeNumbering>) => { setNumbering((n) => cleanBarcodeNumbering({ ...n, ...patch })); setNumMsg(''); };
  const saveNumbering = async () => {
    setBusy(true);
    try {
      const r = await posApi.labels.numbering(numbering);
      setNumbering(cleanBarcodeNumbering(r.numbering));
      setNumMsg(r.ok ? w('numberingSavedDesk') : (sayText(r.error) || w('notSaved')));
    } catch (e: any) { setNumMsg(e?.message ?? w('notSaved')); }
    finally { setBusy(false); }
  };

  return (
    <div className="p-4 space-y-4 text-gray-200" data-testid="labels-tab">
      <div>
        <h2 className="text-lg font-semibold text-white">{w('labelsTitle')}</h2>
        <p className="text-sm text-gray-400" data-testid="labels-intro">{labelsIntro(setup.business.type, w)} {w('everyLabelBarcode')}</p>
      </div>

      <section className="bg-gray-800 border border-gray-700 rounded-xl p-3 space-y-2">
        <h3 className="font-semibold text-white">{w('itemsStep')}</h3>
        <div className="flex flex-wrap gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={w('searchByNameBarcode', { what: businessTerms(setup.business.type, termWords).products.toLowerCase() })} className={`${field} flex-1`} />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            <option value="">{w('allCategories')}</option>
            {categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <button className={btn} onClick={() => addAll(shown)}>{w('addAllShown')}</button>
          <button className={btn} onClick={() => addAll(products.filter((p) => isGeneratedCode(p.barcode, numbering)))}>{w('addGenerated')}</button>
          <button className={btn} onClick={() => setQty({})}>{c('clear')}</button>
        </div>
        <div className="max-h-64 overflow-y-auto">
          {shown.slice(0, 200).map((p) => (
            <div key={p.id} className="flex items-center gap-2 py-1 border-b border-gray-700/60 text-sm">
              <span className="flex-1">{p.name}</span>
              <span className="font-mono text-xs text-gray-400" dir="ltr">{p.barcode || <span className="text-amber-300">{w('noBarcode')}</span>}</span>
              <input type="number" min={0} max={999} value={qty[p.id] ?? 0} aria-label={w('labelsOf', { name: p.name })} dir="ltr"
                onChange={(e) => setQty((cur) => ({ ...cur, [p.id]: Math.max(0, Math.min(999, Math.floor(Number(e.target.value) || 0))) }))}
                className={`${field} w-20 text-end`} />
            </div>
          ))}
        </div>
        <p className="text-sm text-gray-400">{w('itemsN', { count: picked.length })}, {w('labelsN', { count: total })}.
          {missing.length > 0 && <span className="text-amber-300" data-testid="labels-missing"> {w('missingDesk', { count: missing.length })} {setup.canGenerate
            ? w('generatedOnPrintNet') : w('askManagerThem')}</span>}</p>
      </section>

      <section className="bg-gray-800 border border-gray-700 rounded-xl p-3 space-y-2">
        <h3 className="font-semibold text-white">{w('theLabel')}</h3>
        <div className="flex flex-wrap gap-2 items-center text-sm" dir="ltr">
          <select className={field} aria-label={w('labelSize')}
            value={LABEL_SIZE_PRESETS.some((s) => s.widthMm === settings.widthMm && s.heightMm === settings.heightMm) ? `${settings.widthMm}x${settings.heightMm}` : 'custom'}
            onChange={(e) => { if (e.target.value !== 'custom') { const [wd, h] = e.target.value.split('x').map(Number); set({ widthMm: wd, heightMm: h }); } }}>
            {LABEL_SIZE_PRESETS.map((s) => <option key={`${s.widthMm}x${s.heightMm}`} value={`${s.widthMm}x${s.heightMm}`}>{s.widthMm} × {s.heightMm} {w('mm')}</option>)}
            <option value="custom">{w('custom')}</option>
          </select>
          <input type="number" className={`${field} w-16`} aria-label={w('widthMm')} value={settings.widthMm} onChange={(e) => set({ widthMm: Number(e.target.value) })} />×
          <input type="number" className={`${field} w-16`} aria-label={w('heightMm')} value={settings.heightMm} onChange={(e) => set({ heightMm: Number(e.target.value) })} />{w('mm')}
          <span className="ms-2">{w('gap')}</span><input type="number" className={`${field} w-14`} aria-label={w('gapMm')} value={settings.gapMm} onChange={(e) => set({ gapMm: Number(e.target.value) })} />{w('mm')}
          <select className={field} value={settings.dpi} onChange={(e) => set({ dpi: Number(e.target.value) === 300 ? 300 : 203 })}>
            <option value={203}>203 dpi</option><option value={300}>300 dpi</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {/* A574: no Barcode switch — every label carries one. */}
          {SHOWS.map(([k, label]) => (
            <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={settings[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<LabelSettings>)} />{label === 'name' || label === 'price' ? c(label) : w(label)}</label>
          ))}
          <label className="flex items-center gap-1">{w('afterPrice')} <input className={`${field} w-24`} maxLength={20} value={settings.unitText} onChange={(e) => set({ unitText: e.target.value })} placeholder={w('perKg')} /></label>
        </div>
        <div className="bg-white rounded-md p-2 inline-block">{preview ? <div dangerouslySetInnerHTML={{ __html: labelSvg(preview) }} /> : <span className="text-gray-500 text-sm">{w('noItems')}</span>}</div>
        {first && !firstBars && <p className="text-xs text-gray-400">{w('exampleCode', { name: first.name })}</p>}
        {preview?.warnings.map((x) => <p key={x} className="text-xs text-amber-300">{x}</p>)}
      </section>

      {/* A574: barcode numbering — how new barcodes are made. */}
      <section className="bg-gray-800 border border-gray-700 rounded-xl p-3 space-y-2" data-testid="barcode-numbering">
        <h3 className="font-semibold text-white">{w('numbering')}</h3>
        <p className="text-xs text-gray-400">{w('numberingHelpDesk')}</p>
        <div className="flex flex-wrap gap-2 items-center text-sm">
          <select className={field} aria-label={w('barcodeFormat')} value={numbering.format} disabled={!setup.canGenerate}
            onChange={(e) => setNum({ format: e.target.value as NumberingFormat })}>
            {(Object.keys(FORMAT_LABEL) as NumberingFormat[]).map((k) => <option key={k} value={k}>{w(FORMAT_LABEL[k])}</option>)}
          </select>
          <label className="flex items-center gap-1">{w('prefix')} <input className={`${field} w-24 font-mono`} inputMode="numeric" dir="ltr" value={numbering.prefix} disabled={!setup.canGenerate}
            onChange={(e) => setNum({ prefix: e.target.value })} aria-label={w('prefix')} /></label>
          <label className="flex items-center gap-1">{w('startAt')} <input type="number" min={1} className={`${field} w-28`} dir="ltr" value={numbering.start} disabled={!setup.canGenerate}
            onChange={(e) => setNum({ start: Number(e.target.value) })} aria-label={w('startNumber')} /></label>
          {numbering.format === 'CODE128N' ? (
            <>
              <label className="flex items-center gap-1">{w('digits')} <input type="number" min={CODE128N_MIN_LENGTH} max={CODE128N_MAX_LENGTH} className={`${field} w-16`} dir="ltr" value={numbering.length}
                disabled={!setup.canGenerate} onChange={(e) => setNum({ length: Number(e.target.value) })} aria-label={w('numberOfDigits')} /></label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={numbering.checkDigit} disabled={!setup.canGenerate}
                onChange={(e) => setNum({ checkDigit: e.target.checked })} />{w('addCheckDigit')}</label>
            </>
          ) : <span className="text-gray-400">{w('digitsFixedDesk', { count: numbering.length })}</span>}
        </div>
        {numPreview && (
          <div className="text-xs space-y-0.5">
            <p className="text-gray-400">{numPreview.describe}</p>
            <p className="text-gray-300">{w('next')} <span className="font-mono" dir="ltr">{numPreview.next.join(', ') || '—'}</span> · {w('codesLeft', { count: numPreview.remaining })}</p>
            {numPreview.exhausted && <p className="text-red-300">{w('rangeUsedUp')}</p>}
            {numPreview.warnings.map((x) => <p key={x} className="text-amber-300">{x}</p>)}
          </div>
        )}
        {setup.canGenerate
          ? <div className="flex items-center gap-2"><button className={btn} onClick={saveNumbering} disabled={busy}>{w('saveNumbering')}</button>{numMsg && <span className="text-xs text-gray-300">{numMsg}</span>}</div>
          : <p className="text-xs text-gray-500">{w('needsEditRight')}</p>}
      </section>

      <section className="bg-gray-800 border border-gray-700 rounded-xl p-3 space-y-2">
        <h3 className="font-semibold text-white">{w('printerStep')}</h3>
        <select className={field} value={printer.path} onChange={(e) => setP({ path: e.target.value as LabelPath })} aria-label={w('printOn')}>
          {(Object.keys(PATH_LABEL) as LabelPath[]).map((k) => <option key={k} value={k}>{w(PATH_LABEL[k])}</option>)}
        </select>
        {printer.path === 'windows' && (
          <div className="text-sm space-y-1">
            <select className={field} value={printer.windowsPrinter} onChange={(e) => setP({ windowsPrinter: e.target.value })}>
              <option value="">{w('windowsDefault')}</option>
              {windowsPrinters.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <p className="text-xs text-gray-400">{w('windowsPaper', { w: settings.widthMm, h: settings.heightMm })}</p>
          </div>
        )}
        {(printer.path === 'tspl' || printer.path === 'zpl') && (
          <div className="text-sm space-y-1">
            <input className={`${field} w-72`} dir="ltr" value={printer.rawTarget} onChange={(e) => setP({ rawTarget: e.target.value })} placeholder={w('rawPlaceholder')} />
            <select className={field} value="" onChange={(e) => { if (e.target.value) setP({ rawTarget: `printer:${e.target.value}` }); }}>
              <option value="">{w('usbPick')}</option>
              {windowsPrinters.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <p className="text-xs text-gray-400">{w('rawHelp')}</p>
          </div>
        )}
        {printer.path === 'escpos' && (
          <div className="text-sm space-y-1">
            <input className={`${field} w-72`} dir="ltr" value={printer.escposTarget} onChange={(e) => setP({ escposTarget: e.target.value })}
              placeholder={setup.receiptPrinter ? w('thisReceiptPrinter', { target: setup.receiptPrinter.target }) : w('ipOrName')} />
            <select className={field} value={printer.escposWidthMm} onChange={(e) => setP({ escposWidthMm: Number(e.target.value) === 58 ? 58 : 80 })}>
              <option value={80}>80 mm</option><option value={58}>58 mm</option>
            </select>
            <select className={field} value={printer.escposMode} onChange={(e) => setP({ escposMode: e.target.value === 'raster' ? 'raster' : 'gsk' })}>
              <option value="gsk">{w('printerDraws')}</option><option value="raster">{w('sendImage')}</option>
            </select>
          </div>
        )}
        <div className="flex flex-wrap gap-2 items-center">
          <button onClick={print} disabled={busy || total === 0} data-testid="labels-print"
            className="px-4 py-2 rounded-md bg-action-500 hover:bg-action-400 text-gray-950 text-sm font-semibold disabled:opacity-40">
            {busy ? w('printing') : w('printNLabels', { count: total })}</button>
          <button onClick={save} disabled={busy} className={btn}>{w('saveSettings')}</button>
        </div>
        {msg && <p className={`text-sm ${msg.ok ? 'text-gray-200' : 'text-red-300'}`} data-testid="labels-msg">{msg.text}</p>}
      </section>
    </div>
  );
}
