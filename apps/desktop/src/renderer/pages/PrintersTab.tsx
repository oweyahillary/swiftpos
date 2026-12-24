/**
 * PrintersTab — printer setup and diagnostics, from the manager screen.
 *
 * The same settings were previously only reachable from the 🖨 icon on the POS
 * screen, which is the wrong place to be standing when a printer is not working:
 * you end up ringing throwaway sales to produce a ticket to look at.
 *
 * Each printer therefore gets a TEST button that prints a representative sample
 * through the exact code path a real sale uses — same builders, same silent
 * print, same page sizing. A test that took a shortcut would be worse than no
 * test at all, because it would pass while the real thing failed.
 *
 * Settings live in localStorage per device (see usePrinterSettings), so this is
 * per-till configuration and nothing here syncs.
 */

import { useEffect, useState } from 'react';
import { usePrinterSettings, PRINTER_DEFAULTS } from '../hooks/usePrinterSettings';
import { posApi } from '../lib/posApi';
import { printReceipt, buildCalibrationTicket, buildThermalDocument } from '../lib/printReceipt';
import PaperWidthControl from '../components/PaperWidthControl';
import StationsPanel from '../components/StationsPanel';
import { printKOT, buildKOTHtml } from '../lib/printKOT';
import { printDispatcher, buildDispatcherHtml } from '../lib/printDispatcher';
import type { TicketLine } from '../lib/ticketLines';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { SETTINGS_PRINTING_WORDS } from '@zaptill/core/words/office/settings/printing';

/** What a test print puts on paper and names its print job — the printer's English, as a real ticket prints it. */
const PRINT_SAMPLE = {
  widthTest: 'Width test', sampleItem: 'Sample item', anotherLine: 'Another line', job: 'ZapTill — test receipt',
} as const;

// A sample order that exercises the things that actually break: a combo with
// components, a line with a variant qualifier, a non-kitchen line that must be
// filtered off the KOT but kept on the dispatcher ticket, and a long name that
// tests wrapping at 58mm.
// stationIds empty throughout: the sample exercises the UNCONFIGURED path, which
// is what a till prints before anyone has set stations up — and therefore the
// behaviour most worth being able to preview.
const SAMPLE_LINES: TicketLine[] = [
  {
    name: 'Kanka Combo', quantity: 2, qualifier: '', isKitchen: false, stationIds: [],
    components: [
      { name: 'Kanka Beef',      quantity: 1, isKitchen: true,  stationIds: [] },
      { name: 'Ugali',           quantity: 1, isKitchen: true,  stationIds: [] },
      { name: 'Kachumbari',      quantity: 1, isKitchen: true,  stationIds: [] },
      { name: 'Coca-Cola 500ml', quantity: 1, isKitchen: false, stationIds: [] },
    ],
  },
  { name: '3PC Chicken & Chips Large', quantity: 1, qualifier: 'Spicy, Extra sauce', components: [], isKitchen: true,  stationIds: [] },
  { name: 'Dasani Water 500ml',        quantity: 3, qualifier: '',                   components: [], isKitchen: false, stationIds: [] },
];

const kitchenSample = SAMPLE_LINES
  .map(l => ({ ...l, components: l.components.filter(c => c.isKitchen) }))
  .filter(l => l.components.length > 0 || (l.components.length === 0 && l.isKitchen));

type Status = { kind: 'idle' | 'busy' | 'ok' | 'warn' | 'err'; msg?: string };

// Module scope, deliberately. This was defined INSIDE the component body — a
// brand-new component TYPE on every render, so React unmounted and remounted
// the <select> each time the parent re-rendered. Status-dot probes and the
// width detection re-render constantly, so an OPEN dropdown snapped shut the
// instant it opened: on the till this read as "I cannot select another
// printer" / "it is stuck on Microsoft Print to PDF" while the printer list
// was fine all along. A component's identity must be stable across renders.
function PrinterPicker({ label, value, onChange, hint, allowNone, printers }: {
  label: string; value: string; onChange: (v: string) => void; hint: string; allowNone: string;
  printers: Array<{ name: string; displayName: string; isDefault: boolean }>;
}) {
  const w = useWords(SETTINGS_PRINTING_WORDS);
  return (
    <div>
      <label className="block text-sm text-gray-300 mb-1">{label}</label>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
      >
        <option value="">{allowNone}</option>
        {printers.map(p => (
          <option key={p.name} value={p.name}>
            {p.isDefault ? w('windowsDefault', { name: p.displayName || p.name }) : (p.displayName || p.name)}
          </option>
        ))}
        {/* A saved printer stays selectable even if Windows does not list it
            right now (unplugged) — same rule as the POS modal. */}
        {value && !printers.some(p => p.name === value) && <option value={value}>{w('saved', { name: value })}</option>}
      </select>
      <p className="text-xs text-gray-300 mt-1">{hint}</p>
    </div>
  );
}

export default function PrintersTab({ currency = 'KES' }: { currency?: string }) {
  usePageLanguage();
  const w = useWords(SETTINGS_PRINTING_WORDS);
  // Prints the nested-bar width test. This lives here as well as in the POS
  // modal because the Printers tab is where anyone actually sets a printer up,
  // and the test was previously only reachable from the till screen.
  const handleWidthTest = async () => {
    const doc = buildThermalDocument(
      buildCalibrationTicket(settings.paperWidth, posApi.version, settings.printWidthMm || null),
      settings, PRINT_SAMPLE.widthTest, 1);
    await posApi.print.html({
      html: doc,
      deviceName: settings.receiptPrinterName,
      paperWidthMm: settings.paperWidth,
      copies: 1,
    }).catch(() => {});
  };

  const { settings, save, reset } = usePrinterSettings();
  const [printers, setPrinters] = useState<Array<{ name: string; displayName: string; isDefault: boolean }>>([]);
  // Which station kinds are configured. When a Kitchen station exists, the
  // legacy "Kitchen ticket" card below is REPLACED by a pointer — two screens
  // both claiming to own the kitchen printer is how one gets set and the
  // other silently wins. The legacy values are kept as silent fallbacks for a
  // station with no printer bound (the print path already falls back to them).
  const [stationKinds, setStationKinds] = useState<Set<string>>(new Set());
  const [loading, setLoading]   = useState(true);
  const [loadErr, setLoadErr]   = useState('');
  const [status, setStatus]     = useState<Record<string, Status>>({});

  const setStat = (k: string, s: Status) => setStatus(p => ({ ...p, [k]: s }));

  // Same ping the cashier's modal uses. Prints nothing.
  const [probes, setProbes] = useState<Record<string, { ok: boolean; state: string } | 'checking'>>({});

  // 0.5.27 — the exclusion list the PRINTER applies, not the per-till
  // localStorage copy this screen used to preview with. The two could disagree,
  // so a preview could show a drink dropped that the printer would send. It is
  // read-only here: the value is owned by the cloud today, by the node under
  // PHASE6, and this screen only shows what will happen.
  const [liveExclusions, setLiveExclusions] = useState<string>('');
  useEffect(() => {
    let alive = true;
    window.swiftpos.escpos.kitchenExclusions()
      .then(r => { if (alive) setLiveExclusions((r?.terms ?? []).join('\n')); })
      .catch(() => { /* preview falls back to the built-in rule alone */ });
    return () => { alive = false; };
  }, []);
  const probe = async (deviceName: string) => {
    if (!deviceName) return;
    setProbes(p => ({ ...p, [deviceName]: 'checking' }));
    try {
      const r = await posApi.print.probe(deviceName);
      setProbes(p => ({ ...p, [deviceName]: r }));
    } catch {
      setProbes(p => ({ ...p, [deviceName]: { ok: false, state: w('couldNotCheck') } }));
    }
  };

  const StatusDot = ({ deviceName }: { deviceName: string }) => {
    if (!deviceName) return null;
    const r = probes[deviceName];
    const colour = r === 'checking' ? 'text-gray-300' : r?.ok ? 'text-green-400' : r ? 'text-amber-400' : 'text-gray-300';
    return <span className={`text-xs ${colour}`}>● {r === 'checking' ? w('checking') : r ? r.state : '—'}</span>;
  };

  const loadPrinters = async () => {
    setLoading(true); setLoadErr('');
    try {
      setPrinters(await posApi.print.list());
    } catch (e: any) {
      setLoadErr(e?.message ?? w('couldNotList'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrinters();
    posApi.manage.listStations()
      .then(sts => setStationKinds(new Set((sts ?? []).filter((x: any) => x.active !== false).map((x: any) => String(x.kind)))))
      .catch(() => { /* stations unreachable = show legacy cards, the safe default */ });
  }, []);
  useEffect(() => {
    [settings.receiptPrinterName, settings.kitchenPrinterName, settings.dispatcherPrinterName]
      .filter(Boolean).forEach(probe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printers, settings.receiptPrinterName, settings.kitchenPrinterName, settings.dispatcherPrinterName]);

  // ── Test prints ─────────────────────────────────────────
  // Each goes through the real helper, so a failure here is a failure at the
  // till. printKOT and printDispatcher report rather than throw when unconfigured.

  // Preview renders the identical HTML in a visible window. Worth stressing why
  // this exists: the print path passes silent:true, which suppresses every OS
  // dialog — so pointing it at "Microsoft Print to PDF" produces no filename
  // prompt and no file. Without a preview there is no way to inspect a ticket
  // until real thermal hardware is on the desk.
  const preview = async (html: string, title: string, k: string) => {
    try {
      await posApi.print.preview({ html, paperWidthMm: settings.paperWidth, title });
      setStat(k, { kind: 'ok', msg: w('previewOpened') });
    } catch (e: any) {
      setStat(k, { kind: 'err', msg: e?.message ?? w('couldNotPreview') });
    }
  };

  const receiptSampleHtml = () => {
    const money = (v: number) => v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const row = (l: string, r: string, bold = false) =>
      `<div style="display:flex;justify-content:space-between;${bold ? 'font-weight:bold;' : ''}"><span>${l}</span><span>${r}</span></div>`;
    const rule = '<p style="border-top:1px dashed #000;margin:4px 0;"></p>';
    return `<div style="font-family:'Courier New',monospace;font-size:12px;color:#000;line-height:1.55;">`
      + `<p style="text-align:center;font-size:17px;font-weight:bold;">TEST PRINT</p>`
      + `<p style="text-align:center;">Receipt printer</p>${rule}`
      + row('Printer:', settings.receiptPrinterName || 'not set')
      + row('Paper:', `${settings.paperWidth}mm`)
      + row('Copies:', String(settings.copies))
      + row('Date:', new Date().toLocaleString('en-KE')) + rule
      + row(PRINT_SAMPLE.sampleItem, money(1234.5))
      + row(PRINT_SAMPLE.anotherLine, money(96.5)) + rule
      + row('TOTAL:', `${currency} ${money(1331)}`, true) + rule
      + `<p style="text-align:center;">${settings.footerMessage || ''}</p>`
      + `<p style="text-align:center;">If the paper stops here, the height is correct.</p></div>`;
  };

  const testReceipt = async () => {
    setStat('receipt', { kind: 'busy' });
    const html = receiptSampleHtml();
    try {
      await printReceipt(html, settings, PRINT_SAMPLE.job);
      setStat('receipt', {
        kind: settings.receiptPrinterName ? 'ok' : 'warn',
        msg: settings.receiptPrinterName
          ? w('sentToPrinter')
          : w('noPrinterDialog'),
      });
    } catch (e: any) {
      setStat('receipt', { kind: 'err', msg: e?.message ?? w('printFailed') });
    }
  };

  const testKitchen = async () => {
    setStat('kitchen', { kind: 'busy' });
    try {
      const r = await printKOT(kitchenSample, {
        orderNumber: 'TEST-KOT', orderType: 'takeaway',
        staffName: 'Test print', notes: 'This is a test ticket — do not cook.',
      }, { ...settings, kitchenExcludeTerms: liveExclusions });
      setStat('kitchen', r.printed
        ? { kind: 'ok', msg: w('kitchenSent') }
        : { kind: 'warn', msg: r.reason ?? w('kitchenOff') });
    } catch (e: any) {
      setStat('kitchen', { kind: 'err', msg: e?.message ?? w('printFailed') });
    }
  };

  const testDispatcher = async () => {
    setStat('dispatcher', { kind: 'busy' });
    if (!settings.dispatcherPrinterName) {
      setStat('dispatcher', { kind: 'warn', msg: w('noDispatcher') });
      return;
    }
    try {
      await printDispatcher(SAMPLE_LINES, {
        orderNumber: 'TEST-DISPATCH', billNumber: 'T1--000',
        orderType: 'delivery', deliveryPerson: 'Test rider',
        staffName: 'Test print', notes: 'This is a test ticket — do not pack.',
      }, settings);
      setStat('dispatcher', { kind: 'ok', msg: w('dispatcherSent') });
    } catch (e: any) {
      setStat('dispatcher', { kind: 'err', msg: e?.message ?? w('printFailed') });
    }
  };

  // ── UI pieces ───────────────────────────────────────────

  const StatusLine = ({ k }: { k: string }) => {
    const s = status[k];
    if (!s || s.kind === 'idle') return null;
    if (s.kind === 'busy') return <p className="text-xs text-gray-400 mt-2">{w('printing')}</p>;
    const colour = s.kind === 'ok' ? 'text-green-400' : s.kind === 'warn' ? 'text-amber-400' : 'text-red-400';
    return <p className={`text-xs mt-2 ${colour}`}>{s.msg}</p>;
  };


  const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5 space-y-4">
      <h3 className="text-white font-semibold">{title}</h3>
      {children}
    </div>
  );

  const Actions = ({ onPrint, onPreview, k, deviceName }: { onPrint: () => void; onPreview: () => void; k: string; deviceName?: string }) => (
    <div className="flex gap-2 items-center flex-wrap">
      {deviceName && (
        <>
          <StatusDot deviceName={deviceName} />
          <button onClick={() => probe(deviceName)}
            className="text-xs text-gray-300 hover:text-white transition-colors me-1">
            {w('testConnection')}
          </button>
        </>
      )}
      <button
        onClick={onPreview}
        className="bg-gray-800 hover:bg-gray-700 text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
      >
        {w('preview')}
      </button>
      <button
        onClick={onPrint}
        disabled={status[k]?.kind === 'busy'}
        className="bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
      >
        {w('testPrint')}
      </button>
    </div>
  );

  return (
    <div className="max-w-3xl space-y-5">

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-400">
          {w('setupFor', { only: '\u0001' }).split('\u0001').map((piece, i) => (
            <span key={i}>{i > 0 && <span className="text-white">{w('thisPosOnly')}</span>}{piece}</span>
          ))}
        </p>
        <button onClick={loadPrinters} className="text-xs text-gray-400 hover:text-white transition-colors">
          {w('refresh')}
        </button>
      </div>

      {loading && <p className="text-sm text-gray-300">{w('reading')}</p>}
      {loadErr  && <p className="text-sm text-red-400">{loadErr}</p>}
      {!loading && !loadErr && printers.length === 0 && (
        <p className="text-sm text-amber-400">
          {w('noPrinters')}
        </p>
      )}

      <Card title={w('stationsRouting')}>
        <StationsPanel printers={printers} settings={settings} save={save} canEdit />
      </Card>

      <Card title={w('customerReceipt')}>
        <PrinterPicker printers={printers}
          label={w('printer')}
          value={settings.receiptPrinterName}
          onChange={v => save({ receiptPrinterName: v })}
          allowNone={w('askEachTime')}
          hint={w('receiptHint')}
        />
        <div className="flex gap-3">
          <div className="flex-1">
            <PaperWidthControl settings={settings} save={save} onWidthTest={handleWidthTest} />
          </div>
          <div className="flex-1">
            <label className="block text-sm text-gray-300 mb-1">{w('copies')}</label>
            <select
              value={settings.copies}
              onChange={e => save({ copies: Number(e.target.value) as 1 | 2 })}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
            >
              <option value={1}>{w('copiesOne')}</option>
              <option value={2}>{w('copiesTwo')}</option>
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm text-gray-300 mb-1">{w('footerMessage')}</label>
          <input
            value={settings.footerMessage}
            onChange={e => save({ footerMessage: e.target.value })}
            className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm"
          />
        </div>
        <Actions k="receipt" deviceName={settings.receiptPrinterName} onPrint={testReceipt}
          onPreview={() => preview(receiptSampleHtml(), w('receiptPreview'), 'receipt')} />
        <StatusLine k="receipt" />
      </Card>

      <Card title={w('exclusions')}>
        <p className="text-sm text-gray-300 mb-1">
          {w('exclusionsNote', { never: '\u0001', example: '\u0002' }).split(/([\u0001\u0002])/).map((piece, i) =>
            piece === '\u0001' ? <span key={i} className="font-medium text-gray-100">{w('neverPrint')}</span>
            : piece === '\u0002' ? <span key={i} className="font-mono">{w('example')}</span>
            : <span key={i}>{piece}</span>)}
        </p>
        {/*
          READ-ONLY as of 0.5.27. This used to be an editable per-till box in
          localStorage, and the live printer used a different, server-synced
          list — so a term typed here changed the preview and nothing else. Two
          lists, one screen, silently disagreeing.

          Now it shows what the printer actually applies. Editing moves to the
          branch under PHASE6; until then it is changed on the web dashboard.
        */}
        <textarea
          value={liveExclusions}
          readOnly
          placeholder={w('noneBuiltIn')}
          spellCheck={false}
          className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-gray-300 text-sm font-mono h-20 resize-y cursor-default"
        />
        <p className="text-xs text-gray-400 mt-1">
          {w('appliesOnTop', { every: '\u0001' }).split('\u0001').map((piece, i) => (
            <span key={i}>{i > 0 && <span className="font-medium text-gray-300">{w('everyPos')}</span>}{piece}</span>
          ))}
        </p>
        <p className="text-xs text-gray-500 mt-1">
          {w('editedOnWeb')}
        </p>
      </Card>

      {stationKinds.has('kitchen') ? (
        <Card title={w('kitchenTicket')}>
          <p className="text-sm text-gray-300">
            {w('handledKitchen', { stations: '\u0001' }).split('\u0001').map((piece, i) => (
              <span key={i}>{i > 0 && <span className="text-gray-100 font-medium">{w('stationsRouting')}</span>}{piece}</span>
            ))}
          </p>
        </Card>
      ) : (
      <Card title={w('kitchenTicket')}>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input
            type="checkbox"
            checked={settings.kitchenEnabled}
            onChange={e => save({ kitchenEnabled: e.target.checked })}
            className="accent-action-500"
          />
          {w('printKitchen')}
        </label>
        <PrinterPicker printers={printers}
          label={w('printer')}
          value={settings.kitchenPrinterName}
          onChange={v => save({ kitchenPrinterName: v })}
          allowNone={w('noneChosen')}
          hint={w('kitchenHint')}
        />
        <Actions k="kitchen" deviceName={settings.kitchenPrinterName} onPrint={testKitchen}
          onPreview={() => preview(
            buildKOTHtml(kitchenSample, { orderNumber: "TEST-KOT", orderType: "takeaway",
              staffName: "Test print", notes: "Test ticket — do not cook." },
              settings.paperWidth, liveExclusions),
            w('kitchenPreview'), 'kitchen')} />
        <StatusLine k="kitchen" />
      </Card>

      )}

      {stationKinds.has('dispatch') ? (
        <Card title={w('dispatcherTicket')}>
          <p className="text-sm text-gray-300">
            {w('handledDispatch', { stations: '\u0001' }).split('\u0001').map((piece, i) => (
              <span key={i}>{i > 0 && <span className="text-gray-100 font-medium">{w('stationsRouting')}</span>}{piece}</span>
            ))}
          </p>
        </Card>
      ) : (
      <Card title={w('dispatcherTicket')}>
        <PrinterPicker printers={printers}
          label={w('printer')}
          value={settings.dispatcherPrinterName}
          onChange={v => save({ dispatcherPrinterName: v })}
          allowNone={w('noPacking')}
          hint={w('dispatcherHint')}
        />
        <Actions k="dispatcher" deviceName={settings.dispatcherPrinterName} onPrint={testDispatcher}
          onPreview={() => preview(
            buildDispatcherHtml(SAMPLE_LINES, { orderNumber: "TEST-DISPATCH", billNumber: "T1--000",
              orderType: "delivery", deliveryPerson: "Test rider", staffName: "Test print",
              notes: "Test ticket — do not pack." }, settings.paperWidth, "DISPATCH"),
            w('dispatcherPreview'), 'dispatcher')} />
        <StatusLine k="dispatcher" />
      </Card>
      )}

      <div className="flex items-center justify-between pt-2">
        <p className="text-xs text-gray-300">
          {w('previewNote', { preview: '\u0001' }).split('\u0001').map((piece, i) => (
            <span key={i}>{i > 0 && <span className="text-gray-300">{w('previewWord')}</span>}{piece}</span>
          ))}
        </p>
        <button
          onClick={() => { reset(); setStatus({}); }}
          className="text-xs text-gray-300 hover:text-red-400 transition-colors whitespace-nowrap ms-4"
        >
          {w('resetDefaults')}
        </button>
      </div>

      <p className="text-xs text-gray-400">
        {w('defaults', { width: PRINTER_DEFAULTS.paperWidth, copies: PRINTER_DEFAULTS.copies })}
      </p>
    </div>
  );
}
