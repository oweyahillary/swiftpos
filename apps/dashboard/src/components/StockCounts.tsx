import { useCallback, useEffect, useMemo, useState } from 'react';
import { printDocument } from '../lib/printDocument';
import { money, dateTime } from '../lib/format';
import Pager, { usePageSize } from './Pager';   // A475
import { paginate } from '@zaptill/core/paginate';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4 (the printed count sheets stay English)
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_COUNTS_WORDS } from '@zaptill/core/words/office/catalogue/counts';

/**
 * StockCounts — A394: stock take. One screen for the owner (Stock › Stock counts) and the manager (Manager › Stock
 * count); the cloud decides what each may see (routes/stockTakes.ts).
 *
 * Owner, 2026-10-04: "We are missing a stock take module" — "Yes the count should be blind, I would recommend freeze but
 * we leave that as a feature which the owner will decide".
 *
 *   Start   — a branch; stocked products, ingredients, or both; everything or chosen categories.
 *   Count   — type what is on the shelf. Blind: the system's figure is never shown while counting.
 *   Hand in — the count goes to review.
 *   Review  — (someone who may change stock: the owner by default) the differences and their value; send items back
 *             to be counted again; post — stock changes by the differences.
 */

export interface CountsClient {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
}

interface Line {
  id: string; item_kind: 'product' | 'ingredient'; name: string; unit: string | null; category: string | null;
  by_piece: boolean; counted_qty: number | string | null; counted_at: string | null; counted_by_name: string | null;
  recount: boolean; unit_cost?: number | string | null;
  expected_qty?: number | string | null; late_sales?: number | string | null; expected_final?: number | string | null;
  variance?: number | string | null; variance_value?: number | string | null; previous_count?: number | string | null;
}
interface Summary { items: number; counted: number; notCounted: number; withVariance: number; shortValue: number; overValue: number; netValue: number }
interface Take {
  id: string; ref: string; status: 'counting' | 'review' | 'posted' | 'cancelled'; freeze: boolean; note: string | null;
  branch_id: string; branch_name?: string | null; started_at: string; started_by_name: string | null;
  submitted_at: string | null; submitted_by_name: string | null; posted_at: string | null; posted_by_name: string | null;
  cancelled_at?: string | null; can_review: boolean; summary: Summary | null;
  progress: { items: number; counted: number; not_counted: number }; lines: Line[];
}
interface ListRow {
  id: string; ref: string; status: Take['status']; freeze: boolean; started_at: string; started_by_name: string | null;
  posted_at: string | null; posted_by_name: string | null; summary: Summary | null; branches?: { name?: string } | null;
}

// label = a CATALOGUE_COUNTS_WORDS key
const STATUS: Record<Take['status'], { label: keyof typeof CATALOGUE_COUNTS_WORDS.en; cls: string }> = {
  counting:  { label: 'statusCounting',  cls: 'bg-gray-700 text-gray-200' },
  review:    { label: 'statusReview',    cls: 'bg-amber-500/10 text-amber-400' },
  posted:    { label: 'statusPosted',    cls: 'bg-swift/15 text-swift-text' },
  cancelled: { label: 'statusCancelled', cls: 'bg-gray-700 text-gray-300' },
};

/** The printed sheets' titles — a printout stays English (its labels below too). */
const PRINTED = { differences: 'STOCK COUNT — DIFFERENCES', sheet: 'STOCK COUNT SHEET' } as const;
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const fmtQty = (v: unknown): string => { const n = num(v); return n === null ? '—' : String(Math.round(n * 100) / 100); };
/** A506: a money figure the cloud may strip (no menu.costs / reports.costs — A494): '—', never "KES 0.00". */
const cash = (v: unknown, currency: string): string => { const n = num(v); return n === null ? '—' : money(n, currency); };
const errText = (e: unknown, fallback: string) => (e as { message?: string })?.message || fallback;

export default function StockCounts({ client, branchId, branches, currency = 'KES', business, canStart = true, isOwner = false, canFreeze = false }: {
  client: CountsClient;
  /** The branch to count. The owner picks it in the sidebar; a manager is locked to their own. */
  branchId: string | null;
  branches?: { id: string; name: string }[];
  currency?: string;
  business?: { name: string; address?: string | null; phone?: string | null } | null;
  canStart?: boolean;
  /** The owner sees the freeze switch ("the owner will decide"). */
  isOwner?: boolean;
  /** A502: someone the owner gave inventory.count_freeze sees it too. */
  canFreeze?: boolean;
}) {
  const w = useWords(CATALOGUE_COUNTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [list, setList] = useState<ListRow[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true); setError('');
    try { setList(await client.get<ListRow[]>(`/api/stock-takes${branchId ? `?branch_id=${branchId}` : ''}`)); }
    catch (e) { setError(errText(e, w('couldNotLoadList'))); }
    finally { setLoading(false); }
  }, [branchId]);   // eslint-disable-line react-hooks/exhaustive-deps — client is a new object every render (POSAuthContext)

  useEffect(() => { void loadList(); }, [loadList]);
  // A475: the counts (the last 60) in pages (25 / 50 / 100, remembered in this browser). The open count is found in
  // every row. Another branch → page 1.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.stockCounts');
  useEffect(() => { setPage(1); }, [branchId]);
  const paged = paginate(list, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  if (openId) {
    return <CountScreen client={client} id={openId} currency={currency} business={business}
      onClose={() => { setOpenId(null); void loadList(); }} />;
  }

  const open = list.find((t) => t.status === 'counting' || t.status === 'review');
  const branchName = (id: string | null) => branches?.find((b) => b.id === id)?.name;

  return (
    <div className="space-y-5" data-testid="stock-counts">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{w('title')}</h1>
          <p className="mt-0.5 text-sm text-gray-400">{w('sub')}</p>
        </div>
        {canStart && !open && (
          <button disabled={!branchId} onClick={() => setStarting(true)} data-testid="start-count"
            className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">
            {w('startCount')}
          </button>
        )}
      </div>
      {(isOwner || canFreeze) && <FreezeSwitch client={client} />}
      {!branchId && <p className="rounded-xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-400">{w('chooseBranch')}</p>}

      {open && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-swift/40 bg-swift/5 p-4">
          <div>
            <div className="text-sm font-semibold text-white">{open.ref} — {w(STATUS[open.status].label)}{open.branches?.name ? ` · ${open.branches.name}` : ''}</div>
            <div className="mt-0.5 text-xs text-gray-400">
              {w('startedBy', { when: dateTime(open.started_at), name: open.started_by_name ?? '—' })}
              {open.freeze ? w('frozenTag') : w('sellingTag')}
            </div>
          </div>
          <button onClick={() => setOpenId(open.id)} className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950">
            {open.status === 'counting' ? w('continueCounting') : w('open')}
          </button>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="overflow-hidden rounded-xl border border-gray-800">
        <table className="w-full text-sm">
          <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="px-4 py-2">{w('count')}</th><th className="px-4 py-2">{c('status')}</th><th className="hidden px-4 py-2 sm:table-cell">{w('started')}</th>
              <th className="hidden px-4 py-2 md:table-cell">{w('posted')}</th><th className="px-4 py-2 text-end">{w('difference')}</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {loading && <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">{c('loading')}</td></tr>}
            {!loading && !list.length && <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">{w('noCounts')}</td></tr>}
            {paged.items.map((t) => (
              <tr key={t.id} onClick={() => setOpenId(t.id)} className="cursor-pointer hover:bg-gray-900/60">
                <td className="px-4 py-3 text-white">{t.ref}<div className="text-xs text-gray-500">{t.branches?.name ?? branchName(null) ?? ''}</div></td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[t.status].cls}`}>{w(STATUS[t.status].label)}</span></td>
                <td className="hidden px-4 py-3 text-gray-400 sm:table-cell">{dateTime(t.started_at)}<div className="text-xs text-gray-500">{t.started_by_name ?? ''}</div></td>
                <td className="hidden px-4 py-3 text-gray-400 md:table-cell">{dateTime(t.posted_at)}<div className="text-xs text-gray-500">{t.posted_by_name ?? ''}</div></td>
                <td dir="ltr" className={`px-4 py-3 text-end ${t.summary && t.summary.netValue < 0 ? 'text-red-400' : 'text-gray-300'}`}>
                  {t.summary && t.status === 'posted' ? cash(t.summary.netValue, currency) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && list.length > 0 && (
          <Pager paged={paged} noun="counts" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>

      {starting && branchId && (
        <StartCount client={client} branchId={branchId} branchName={branchName(branchId)}
          onClose={() => setStarting(false)}
          onStarted={(id) => { setStarting(false); setOpenId(id); }} />
      )}
    </div>
  );
}

// ── The owner's freeze switch ───────────────────────────────────────────────

function FreezeSwitch({ client }: { client: CountsClient }) {
  const w = useWords(CATALOGUE_COUNTS_WORDS);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    client.get<Array<{ key: string; value: unknown }>>('/api/business/settings')
      .then((rows) => setOn(String((Array.isArray(rows) ? rows : []).find((r) => r.key === 'stock_count_freeze')?.value ?? '').replace(/"/g, '') === 'true'))
      .catch(() => setOn(false));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const flip = async () => {
    if (on === null) return;
    setBusy(true); setError('');
    try { await client.post('/api/business/settings', { key: 'stock_count_freeze', value: on ? 'false' : 'true' }); setOn(!on); }
    catch (e) { setError(errText(e, w('couldNotSave'))); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-800 bg-gray-900 p-4" data-testid="freeze-switch">
      <div className="min-w-[220px] flex-1">
        <div className="text-sm font-semibold text-white">{w('freezeTitle')} <span className="ms-1 rounded-full bg-swift/15 px-2 py-0.5 text-[10px] font-medium text-swift-text">{w('recommended')}</span></div>
        <div className="mt-0.5 text-xs text-gray-400">{w('freezeHelp')}</div>
        {error && <div className="mt-1 text-xs text-red-400">{error}</div>}
      </div>
      <button role="switch" aria-checked={!!on} disabled={busy || on === null} onClick={flip}
        className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${on ? 'bg-swift' : 'bg-gray-700'} disabled:opacity-50`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'start-[22px]' : 'start-0.5'}`} />
      </button>
    </div>
  );
}

// ── Start a count ────────────────────────────────────────────────────────────

function StartCount({ client, branchId, branchName, onClose, onStarted }: {
  client: CountsClient; branchId: string; branchName?: string; onClose: () => void; onStarted: (id: string) => void;
}) {
  const w = useWords(CATALOGUE_COUNTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [products, setProducts] = useState(true);
  const [ingredients, setIngredients] = useState(false);
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [ingCats, setIngCats] = useState<string[]>([]);
  const [pickCats, setPickCats] = useState<string[]>([]);
  const [pickIngCats, setPickIngCats] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [freeze, setFreeze] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    client.get<{ id: string; name: string; status?: string }[]>('/api/categories')
      .then((c) => setCats((Array.isArray(c) ? c : []).filter((x) => !x.status || x.status === 'active'))).catch(() => setCats([]));
    client.get<{ category: string | null }[]>(`/api/stock/ingredients?status=active&branch_id=${branchId}`)
      .then((r) => setIngCats([...new Set((Array.isArray(r) ? r : []).map((i) => i.category).filter((c): c is string => !!c))].sort()))
      .catch(() => setIngCats([]));
    client.get<Array<{ key: string; value: unknown }> | Record<string, unknown>>('/api/business/settings')
      .then((s) => {
        const rows = Array.isArray(s) ? s : Object.entries(s).map(([key, value]) => ({ key, value }));
        const v = rows.find((r) => r.key === 'stock_count_freeze')?.value;
        setFreeze(String(v ?? '').replace(/"/g, '') === 'true');
      }).catch(() => setFreeze(null));
  }, [branchId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const start = async () => {
    setBusy(true); setError('');
    try {
      const r = await client.post<{ id: string }>('/api/stock-takes', {
        branch_id: branchId, products, ingredients, category_ids: products ? pickCats : [],
        ingredient_categories: ingredients ? pickIngCats : [], note,
      });
      onStarted(r.id);
    } catch (e) { setError(errText(e, w('couldNotStart'))); }
    finally { setBusy(false); }
  };

  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs ${on ? 'border-swift bg-swift/15 text-white' : 'border-gray-700 text-gray-400 hover:text-white'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-gray-800 bg-gray-900 p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()} data-testid="start-count-form">
        <h2 className="text-lg font-semibold text-white">{w('startTitle')}</h2>
        <p className="mt-0.5 text-sm text-gray-400">{branchName ? w('atBranch', { branch: branchName }) : ''}{w('blindHelp')}</p>

        <div className="mt-4 space-y-4">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{w('whatToCount')}</div>
            <label className="flex items-center gap-2 text-sm text-gray-200">
              <input type="checkbox" checked={products} onChange={(e) => setProducts(e.target.checked)} /> {w('stockedProducts')}
            </label>
            <label className="mt-1 flex items-center gap-2 text-sm text-gray-200">
              <input type="checkbox" checked={ingredients} onChange={(e) => setIngredients(e.target.checked)} /> {w('ingredientsRaw')}
            </label>
          </div>

          {products && cats.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{w('productCats')} <span className="normal-case text-gray-600">{w('noneEverything')}</span></div>
              <div className="flex flex-wrap gap-2">
                {cats.map((x) => <button key={x.id} type="button" className={chip(pickCats.includes(x.id))} onClick={() => setPickCats(toggle(pickCats, x.id))}>{x.name}</button>)}
              </div>
            </div>
          )}
          {ingredients && ingCats.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{w('ingredientCats')} <span className="normal-case text-gray-600">{w('noneAll')}</span></div>
              <div className="flex flex-wrap gap-2">
                {ingCats.map((x) => <button key={x} type="button" className={chip(pickIngCats.includes(x))} onClick={() => setPickIngCats(toggle(pickIngCats, x))}>{x}</button>)}
              </div>
            </div>
          )}

          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={w('notePlaceholder')}
            className="w-full rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-white focus:border-swift focus:outline-none" />

          {freeze !== null && (
            <p className="rounded-xl border border-gray-800 bg-gray-950 px-3 py-2 text-xs text-gray-400" data-testid="freeze-note">
              {freeze
                ? w('freezeOnNote')
                : w('freezeOffNote')}
            </p>
          )}
        </div>

        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white">{c('cancel')}</button>
          <button disabled={busy || (!products && !ingredients)} onClick={start}
            className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">{busy ? w('starting') : w('startCounting')}</button>
        </div>
      </div>
    </div>
  );
}

// ── One count: counting, review, posted ─────────────────────────────────────

function CountScreen({ client, id, currency, business, onClose }: {
  client: CountsClient; id: string; currency: string;
  business?: { name: string; address?: string | null; phone?: string | null } | null; onClose: () => void;
}) {
  const w = useWords(CATALOGUE_COUNTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [take, setTake] = useState<Take | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const load = useCallback(async () => {
    try { setTake(await client.get<Take>(`/api/stock-takes/${id}`)); setError(''); }
    catch (e) { setError(errText(e, w('couldNotLoad'))); }
  }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  // A475: the count's lines in pages (25 / 50 / 100, remembered in this browser) — a count runs to thousands of lines.
  // What is typed is kept per line across pages and Save sends every changed line; the progress, the summary and the
  // printed sheets use every line. A new search or filter → page 1; a save keeps the page (clamped).
  const q = search.trim().toLowerCase();
  const rows = (take?.lines ?? []).filter((l) =>
    (!q || l.name.toLowerCase().includes(q) || (l.category ?? '').toLowerCase().includes(q)) &&
    (!onlyLeft || l.counted_qty === null) &&
    (!onlyDiff || (num(l.variance) ?? 0) !== 0));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.countLines');
  useEffect(() => { setPage(1); }, [search, onlyLeft, onlyDiff, id]);
  const paged = paginate(rows, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  const dirty = useMemo(() => {
    if (!take) return [] as Array<{ line_id: string; qty: string }>;
    return take.lines.filter((l) => typed[l.id] !== undefined && typed[l.id] !== (l.counted_qty === null ? '' : fmtQty(l.counted_qty)))
      .map((l) => ({ line_id: l.id, qty: typed[l.id].trim() }));
  }, [typed, take]);

  const save = async (): Promise<boolean> => {
    if (!dirty.length) return true;
    setBusy(true); setError('');
    try {
      for (let i = 0; i < dirty.length; i += 400) {
        await client.post(`/api/stock-takes/${id}/count`, { counts: dirty.slice(i, i + 400) });
      }
      setTyped({}); setSaved(w('savedCounts', { count: dirty.length }));
      await load();
      return true;
    } catch (e) { setError(errText(e, w('couldNotSaveCounts'))); return false; }
    finally { setBusy(false); }
  };

  const act = async (path: string, body: unknown, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setError(''); setSaved('');
    try { await client.post(`/api/stock-takes/${id}/${path}`, body); setPicked([]); await load(); }
    catch (e) { setError(errText(e, w('didNotWork'))); await load(); }
    finally { setBusy(false); }
  };

  if (!take) {
    return <div className="space-y-3"><button onClick={onClose} className="text-sm text-gray-400 hover:text-white">{w('backToCounts')}</button>
      {error ? <p className="text-sm text-red-400">{error}</p> : <p className="text-sm text-gray-500">{c('loading')}</p>}</div>;
  }

  const counting = take.status === 'counting';
  const review = take.status === 'review' && take.can_review;
  const showDiff = take.can_review && (take.status === 'review' || take.status === 'posted');
  const s = take.summary;

  const printSheet = (withFigures: boolean) => printDocument({
    docType: withFigures ? PRINTED.differences : PRINTED.sheet,
    number: take.ref,
    dateLabel: dateTime(take.started_at),
    accent: withFigures ? '#b45309' : '#475569',
    business: business ?? { name: 'ZapTill' },
    meta: [
      { label: 'Branch', value: take.branch_name ?? '—' },
      { label: 'Started', value: `${dateTime(take.started_at)} — ${take.started_by_name ?? ''}` },
      ...(take.posted_at ? [{ label: 'Posted', value: `${dateTime(take.posted_at)} — ${take.posted_by_name ?? ''}` }] : []),
    ],
    // Blind sheet: no system figure — only the space to write what is on the shelf.
    columns: withFigures
      ? [{ label: 'Item' }, { label: 'Counted', align: 'right' }, { label: 'Expected', align: 'right' }, { label: 'Difference', align: 'right' }, { label: 'Value', align: 'right' }]
      : [{ label: 'Item' }, { label: 'Category' }, { label: 'Unit' }, { label: 'Counted', align: 'right' }],
    rows: withFigures
      ? take.lines.filter((l) => l.counted_qty !== null).map((l) => [l.name, fmtQty(l.counted_qty), fmtQty(l.expected_final), fmtQty(l.variance), cash(l.variance_value, currency)])
      : take.lines.map((l) => [l.name, l.category ?? '', l.unit ?? '', '']),
    totals: withFigures && s ? [
      { label: 'Short', value: cash(s.shortValue, currency) }, { label: 'Over', value: cash(s.overValue, currency) }, { label: 'Net', value: cash(s.netValue, currency) },
    ] : undefined,
    note: take.note,
    signatures: withFigures ? ['Reviewed by', 'Approved by'] : ['Counted by', 'Checked by'],
  });

  return (
    <div className="space-y-4" data-testid="count-screen">
      <button onClick={async () => { if (await save()) onClose(); }} className="text-sm text-gray-400 hover:text-white">{w('backToCounts')}</button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">{take.ref}</h1>
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[take.status].cls}`}>{w(STATUS[take.status].label)}</span>
          </div>
          <p className="mt-0.5 text-sm text-gray-400">
            {w('startedLine', { branch: take.branch_name ?? '', when: dateTime(take.started_at), name: take.started_by_name ?? '—' })}
            {take.freeze && (take.status === 'counting' || take.status === 'review') ? w('frozenShort') : ''}
          </p>
          {take.note && <p className="mt-1 text-xs text-gray-500">{take.note}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => printSheet(false)} className="rounded-xl border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:text-white">{w('printSheet')}</button>
          {showDiff && <button onClick={() => printSheet(true)} className="rounded-xl border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:text-white">{w('printDiff')}</button>}
        </div>
      </div>

      {/* Progress (everyone) */}
      <div>
        <div className="mb-1 flex justify-between text-xs text-gray-400">
          <span>{w('countedOf', { counted: take.progress.counted, items: take.progress.items })}</span>
          {take.progress.not_counted > 0 && <span>{w('nLeft', { count: take.progress.not_counted })}</span>}
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-gray-800">
          <div className="h-full bg-swift" style={{ width: `${take.progress.items ? Math.round((take.progress.counted / take.progress.items) * 100) : 0}%` }} />
        </div>
      </div>

      {showDiff && s && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="count-summary">
          {[
            { label: w('withDiff'), value: String(s.withVariance), cls: 'text-white' },
            { label: w('short'), value: cash(s.shortValue, currency), cls: 'text-red-400' },
            { label: w('over'), value: cash(s.overValue, currency), cls: 'text-swift-text' },
            { label: w('net'), value: cash(s.netValue, currency), cls: s.netValue < 0 ? 'text-red-400' : 'text-white' },
          ].map((x) => (
            <div key={x.label} className="rounded-xl border border-gray-800 bg-gray-900 p-3">
              <div className="text-xs text-gray-500">{x.label}</div>
              <div className={`mt-1 text-lg font-semibold ${x.cls}`} dir="ltr">{x.value}</div>
            </div>
          ))}
        </div>
      )}

      {take.status === 'review' && !take.can_review && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-300">{w('handedIn', { when: dateTime(take.submitted_at) })}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={w('searchItems')}
          className="min-w-[180px] flex-1 rounded-xl border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-white focus:border-swift focus:outline-none" />
        {counting && <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={onlyLeft} onChange={(e) => setOnlyLeft(e.target.checked)} /> {w('notCountedYet')}</label>}
        {showDiff && <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> {w('onlyDiff')}</label>}
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-800">
        <table className="w-full text-sm">
          <thead className="bg-gray-900 text-start text-xs uppercase tracking-wide text-gray-500">
            <tr>
              {review && <th className="w-8 px-3 py-2" />}
              <th className="px-3 py-2">{w('item')}</th>
              <th className="px-3 py-2 text-end">{w('counted')}</th>
              {showDiff && <><th className="hidden px-3 py-2 text-end sm:table-cell">{w('expected')}</th><th className="px-3 py-2 text-end">{w('difference')}</th>
                <th className="hidden px-3 py-2 text-end md:table-cell">{w('value')}</th></>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {paged.items.map((l) => {
              const v = num(l.variance) ?? 0;
              const late = num(l.late_sales) ?? 0;
              return (
                <tr key={l.id} className={l.recount && l.counted_qty === null ? 'bg-amber-500/5' : ''}>
                  {review && (
                    <td className="px-3 py-2"><input type="checkbox" aria-label={w('countAgainOf', { item: l.name })} checked={picked.includes(l.id)}
                      disabled={l.counted_qty === null} onChange={() => setPicked(picked.includes(l.id) ? picked.filter((x) => x !== l.id) : [...picked, l.id])} /></td>
                  )}
                  <td className="px-3 py-2">
                    <div className="text-white">{l.name}</div>
                    <div className="text-xs text-gray-500">
                      {[l.category, l.unit, l.item_kind === 'ingredient' ? w('ingredient') : null].filter(Boolean).join(' · ')}
                      {l.recount && l.counted_qty === null ? <span className="ms-1 text-amber-400">{w('countAgainTag')}</span> : null}
                      {showDiff && num(l.previous_count) !== null ? <span className="ms-1">{w('firstCount', { count: fmtQty(l.previous_count) })}</span> : null}
                      {showDiff && late !== 0 ? <span className="ms-1">{w('lateSales', { count: fmtQty(-late) })}</span> : null}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-end" dir="ltr">
                    {counting ? (
                      <input inputMode="decimal" aria-label={w('countedOfItem', { item: l.name })} data-testid="count-input"
                        value={typed[l.id] ?? (l.counted_qty === null ? '' : fmtQty(l.counted_qty))}
                        onChange={(e) => setTyped({ ...typed, [l.id]: e.target.value.replace(/[^\d.]/g, '') })}
                        onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
                        placeholder={l.by_piece ? w('pcs') : '0'}
                        className="w-24 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1.5 text-end text-white focus:border-swift focus:outline-none" />
                    ) : <span className="text-gray-200">{fmtQty(l.counted_qty)}</span>}
                  </td>
                  {showDiff && <>
                    <td className="hidden px-3 py-2 text-end text-gray-400 sm:table-cell" dir="ltr">{fmtQty(l.expected_final)}</td>
                    <td dir="ltr" className={`px-3 py-2 text-end font-medium ${v < 0 ? 'text-red-400' : v > 0 ? 'text-swift-text' : 'text-gray-500'}`}>
                      {l.counted_qty === null ? '—' : v > 0 ? `+${fmtQty(v)}` : fmtQty(v)}
                    </td>
                    <td className="hidden px-3 py-2 text-end text-gray-400 md:table-cell" dir="ltr">{l.counted_qty === null || num(l.unit_cost) === null ? '—' : money(num(l.variance_value), currency)}</td>
                  </>}
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-gray-500">{w('nothingHere')}</td></tr>}
          </tbody>
        </table>
        {rows.length > 0 && (
          <Pager paged={paged} noun="items" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        )}
      </div>

      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {saved && !error && <p className="text-sm text-swift-text">{saved}</p>}

      <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-gray-800 bg-gray-950 py-3">
        {counting && <>
          <button disabled={busy} onClick={() => act('cancel', {}, w('cancelAskCounting'))}
            className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white">{w('cancelCount')}</button>
          <button disabled={busy || !dirty.length} onClick={() => void save()}
            className="rounded-xl border border-gray-700 px-4 py-2 text-sm text-gray-200 disabled:opacity-40">{busy ? c('saving') : dirty.length ? w('saveN', { count: dirty.length }) : w('save')}</button>
          <button disabled={busy} data-testid="submit-count" onClick={async () => {
            if (!(await save())) return;
            const left = take.lines.filter((l) => l.counted_qty === null).length - dirty.filter((d) => d.qty !== '').length;
            await act('submit', {}, left > 0 ? w('notCountedAsk', { count: left }) : w('handInAsk'));
          }} className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">{w('handIn')}</button>
        </>}
        {review && <>
          <button disabled={busy} onClick={() => act('cancel', {}, w('cancelAskReview'))}
            className="rounded-xl px-4 py-2 text-sm text-gray-400 hover:bg-gray-800 hover:text-white">{w('cancelCount')}</button>
          <button disabled={busy || !picked.length} onClick={() => act('recount', { line_ids: picked })}
            className="rounded-xl border border-gray-700 px-4 py-2 text-sm text-gray-200 disabled:opacity-40">{picked.length ? w('countAgainN', { count: picked.length }) : w('countAgain')}</button>
          <button disabled={busy} data-testid="post-count" onClick={() => act('post', {},
            s && num(s.netValue) !== null ? w('postAskNet', { ref: take.ref, amount: cash(s.netValue, currency) }) : w('postAsk', { ref: take.ref }))}
            className="rounded-xl bg-swift px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-40">{busy ? w('posting') : w('postToStock')}</button>
        </>}
      </div>
    </div>
  );
}
