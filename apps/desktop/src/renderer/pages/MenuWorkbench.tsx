/**
 * MenuWorkbench — ONE menu screen.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * The manager side had four tabs doing different halves of one job: Menu created
 * products, Prices edited prices, Combos defined contents, Import loaded a CSV.
 * To change a combo's price and what it contains you visited three of them, and
 * nothing on any screen told you the other two existed.
 *
 * Worse, each was organised around a DATABASE TABLE rather than around a menu
 * item. In the schema a combo is simply a product that has components — so
 * "Combos" was never a different kind of thing, only a different query.
 *
 * ── THE SHAPE ───────────────────────────────────────────────────────────────
 * A list on the left, one item's full detail on the right. Filters across the
 * top: search, category, and type. Combos are a FILTER, not a tab — the owner's
 * decision and the one the data already supported.
 *
 * Categories are the filters, and they are whatever the site has created. There
 * is no predefined set, because a menu's categories are the menu's own language.
 *
 * ── WHAT IS DELIBERATELY INLINE ─────────────────────────────────────────────
 * Price is editable straight in the list. It is the single most frequent edit by
 * a wide margin, and making it a three-click journey into a detail panel is what
 * produced a separate Prices tab in the first place.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { posApi, type OfflineManage } from '../lib/posApi';
import ChoicesEditor from '../components/ChoicesEditor';
import { useOnlineLicence } from '../lib/onlineLicence';   // A460
import Pager, { usePageSize } from '../components/Pager';   // A472
import { useI18n, useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 3: the second language in force
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_WORKBENCH_WORDS } from '@zaptill/core/words/office/catalogue/workbench';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { dirOf } from '@zaptill/core/languages';
import type { MessageKey } from '@zaptill/core/messages/index';
import { paginate } from '@zaptill/core/paginate';
import { businessTerms } from '@zaptill/core/businessTerms';   // A573: "Set Meals" (food) / "Combos" (shop)
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

interface Category { id: string; name: string }
interface Product {
  id: string;
  name: string;
  /** Multilingual phase 3 (migration 215, local schema 80): the name in the business's second language; null = English. */
  name_second?: string | null;
  base_price: number;
  category_id: string | null;
  description?: string | null;
  is_combo?: boolean;
  status?: string;
}

type TypeFilter = 'all' | 'combo' | 'single' | 'review';

interface Props {
  currency: string;
  /** Opens the CSV/Excel import, kept as its own flow but reachable from here. */
  onOpenImport?: () => void;
  /** A490: menu.edit — the item's details, import. Without it the item is shown read-only. Absent: allowed. */
  canEdit?: boolean;
  /** A490: menu.prices — the inline price. Without it the price is read-only. Absent: allowed. */
  canPrices?: boolean;
  /** A573: the page's name — "Menu" at a restaurant or café, "Products" at a shop (shared/businessTerms.ts). Absent: "Menu". */
  title?: string;
}

export default function MenuWorkbench({ currency, onOpenImport, canEdit = true, canPrices = true, title }: Props) {
  usePageLanguage();
  const w = useWords(CATALOGUE_WORKBENCH_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const termWords = useWords(TERMS_WORDS);
  const [businessType, setBusinessType] = useState<string | null>(null);   // A573: Set Meals vs Combos, kitchen vs order ticket
  useEffect(() => {
    let live = true;
    posApi.config.get().then((c: any) => { if (live) setBusinessType(c?.business_type ?? null); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const terms = businessTerms(businessType, termWords);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [comboItems, setComboItems] = useState<Record<string, any[]>>({});
  // Product ids with at least one group migration 45 could not classify. Loaded
  // once for the whole menu so the filter can find them without opening each item
  // — the point being that an unresolved group nobody looks at stays unresolved.
  const [needsReview, setNeedsReview] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // A345: set while the cloud is out of reach (an offline sign-in, or no connection) — the page then shows what this till
  // has saved, read-only, and says why.
  const [offline, setOffline] = useState<OfflineManage | null>(null);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  // A472: the list in pages. The size is remembered on this till; the page resets when a filter changes.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.menu');

  const [selected, setSelected] = useState<string | null>(null);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [flash, setFlash] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    // Independent, not Promise.all: one failing call must not blank the screen
    // into "no menu items", which reads as an empty menu rather than a failure.
    let loadError = '';
    let [p, c, combos] = await Promise.all([
      posApi.manage.listProducts().catch(e => { loadError = e?.message ?? w('couldNotLoad'); return null; }),
      posApi.manage.listCategories().catch(() => null),
      posApi.manage.listCombos().catch(() => null),
    ]);
    // A345: the cloud is out of reach for an OFFLINE reason → the menu this till sells from, read-only. Any other failure
    // (a refusal, a cloud error) is shown as it is and nothing is substituted.
    let off: OfflineManage | null = null;
    if (!Array.isArray(p)) {
      const cached = await posApi.manage.cachedMenu().catch(() => null);
      if (cached?.offline) {
        off = cached.offline;
        p = cached.products; c = cached.categories; combos = cached.combos;
        loadError = '';
      }
    }
    setOffline(off);
    if (loadError) setError(loadError);
    if (Array.isArray(p)) setProducts(p);
    if (Array.isArray(c)) setCategories(c);
    // One pass over every product's groups. Only run on load, and failures are
    // silent: a review badge is useful, not load-bearing. Not offline: every call would fail.
    if (Array.isArray(p) && !off) {
      void Promise.all(p.map(async (prod: Product) => {
        try {
          const gs = await posApi.manage.listVariantGroups(prod.id);
          return Array.isArray(gs) && gs.some((g: any) => g.kind === 'review') ? prod.id : null;
        } catch { return null; }
      })).then(ids => setNeedsReview(new Set(ids.filter(Boolean) as string[])));
    }
    if (Array.isArray(combos)) {
      const map: Record<string, any[]> = {};
      for (const cb of combos) map[cb.id] = cb.items ?? cb.combo_items ?? [];
      setComboItems(map);
    }
    setLoading(false);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- w only changes with the language; a reload is not wanted then

  useEffect(() => { void load(); }, [load]);

  const catName = useCallback(
    (id: string | null) => categories.find(cat => cat.id === id)?.name ?? w('uncategorised'),
    [categories, w],
  );

  const isCombo = useCallback(
    (p: Product) => (comboItems[p.id]?.length ?? 0) > 0 || p.is_combo === true,
    [comboItems],
  );

  /** Rows matching everything EXCEPT the type filter — the basis for the counts. */
  const scoped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(p => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (catFilter !== 'all' && (p.category_id ?? '') !== catFilter) return false;
      return true;
    });
  }, [products, search, catFilter]);

  const typeCounts = useMemo(() => ([
    { key: 'all'    as TypeFilter, label: w('all'),     count: scoped.length },
    { key: 'single' as TypeFilter, label: w('items'),   count: scoped.filter(p => !isCombo(p)).length },
    { key: 'combo'  as TypeFilter, label: terms.combos,  count: scoped.filter(p => isCombo(p)).length },
    { key: 'review' as TypeFilter, label: w('review'),  count: scoped.filter(p => needsReview.has(p.id)).length },
  ]), [scoped, isCombo, needsReview, terms.combos, w]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(p => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (catFilter !== 'all' && (p.category_id ?? '') !== catFilter) return false;
      if (typeFilter === 'combo' && !isCombo(p)) return false;
      if (typeFilter === 'single' && isCombo(p)) return false;
      if (typeFilter === 'review' && !needsReview.has(p.id)) return false;
      return true;
    });
  }, [products, search, catFilter, typeFilter, isCombo, needsReview]);

  // A472: one page of the filtered list. A new search, category or type starts at page 1; a price saved or a Refresh
  // keeps the page — clamped, so a list that shrank shows its last page instead of an empty one.
  useEffect(() => { setPage(1); }, [search, catFilter, typeFilter]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);

  const savePrice = async (p: Product) => {
    const raw = priceDrafts[p.id];
    if (raw === undefined) return;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0) {
      setError(w('notValidPrice', { value: raw }));
      return;
    }
    if (value === Number(p.base_price)) {          // nothing changed, do not call
      setPriceDrafts(d => { const { [p.id]: _, ...rest } = d; return rest; });
      return;
    }
    setSavingId(p.id);
    try {
      await posApi.manage.updateProduct(p.id, { base_price: value });
      setProducts(prev => prev.map(x => x.id === p.id ? { ...x, base_price: value } : x));
      setPriceDrafts(d => { const { [p.id]: _, ...rest } = d; return rest; });
      setFlash(`${p.name} → ${currency} ${value.toFixed(2)}`);
      setTimeout(() => setFlash(''), 2500);
    } catch (e: any) {
      setError(e?.message ?? w('couldNotSavePrice'));
    } finally { setSavingId(null); }
  };

  // A filter that becomes empty because of a SEARCH looks like the search found
  // nothing. Drop back to All so the reason is visible.
  useEffect(() => {
    if (typeFilter === 'all') return;
    const active = typeCounts.find(t => t.key === typeFilter);
    if (active && active.count === 0) setTypeFilter('all');
  }, [typeCounts, typeFilter]);

  const sel = products.find(p => p.id === selected) ?? null;
  const input = 'bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm';

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white">{title ?? w('menu')}</h2>
          <p className="text-gray-400 text-sm">
            {w('sub')}
          </p>
        </div>
        <div className="flex gap-2">
          {onOpenImport && !offline && canEdit && (
            <button onClick={onOpenImport}
              className="text-xs text-gray-300 hover:text-white border border-gray-700 rounded-lg px-3 py-1.5 transition-colors">
              {w('importExport')}
            </button>
          )}
          <button onClick={load}
            className="text-xs text-gray-400 hover:text-white border border-gray-700 rounded-lg px-3 py-1.5 transition-colors">
            {w('refresh')}
          </button>
        </div>
      </div>

      {offline && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-3">
          <div className="flex-1">
            <p className="text-sm text-amber-300">{sayText(offline.message)}</p>
            <p className="text-xs text-gray-300 mt-1">
              {w('offlineSaved')}
            </p>
          </div>
          <button onClick={load}
            className="text-xs text-gray-300 hover:text-white border border-gray-700 rounded-lg px-3 py-1.5 transition-colors">
            {w('tryAgain')}
          </button>
        </div>
      )}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3">
          <p className="text-sm text-red-300">{error}</p>
        </div>
      )}
      {flash && (
        <div className="bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-2">
          <p className="text-sm text-green-300">{w('savedX', { what: flash })}</p>
        </div>
      )}

      {/* Filters. Categories come from the site's own list — there is no
          predefined set, because a menu's categories are its own language. */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={w('search')}
          className={`${input} flex-1 min-w-[180px]`}
        />
        <select value={catFilter} onChange={e => setCatFilter(e.target.value)} className={input}>
          <option value="all">{w('allCategories')}</option>
          {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
        </select>
        <div className="flex rounded-lg overflow-hidden border border-gray-700">
          {/* Each button carries its own count.
              Without them three of the four look broken on a freshly imported
              menu: nothing is a combo yet, so "Items" returns the same 67 rows as
              "All" and the other two empty the list with no explanation. A filter
              that silently returns everything, or nothing, is indistinguishable
              from one that does not work — so the count goes ON the button, and a
              filter with nothing to show is disabled rather than left to
              disappoint. */}
          {typeCounts.map(({ key, label, count }) => (
            <button
              key={key}
              disabled={count === 0 && key !== 'all'}
              title={count === 0 && key !== 'all' ? w('noneOf', { what: label.toLowerCase() }) : undefined}
              onClick={() => setTypeFilter(key)}
              className={`px-3 py-2 text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                typeFilter === key ? 'bg-action-500/10 text-action-400'
                  : key === 'review' && count > 0 ? 'bg-gray-800 text-amber-400 hover:text-amber-300'
                  : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
            >
              {label} <span className="opacity-60">{count}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-500">
        {loading ? c('loading') : w('ofItems', { shown: filtered.length, total: products.length })}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* ── List ─────────────────────────────────────────────────────────── */}
        <div className="lg:col-span-3 border border-gray-800 rounded-xl overflow-hidden">
          {filtered.length === 0 && !loading ? (
            <div className="text-center py-10 px-4">
              <p className="text-sm text-gray-400">{w('nothingMatches')}</p>
              {/* Name the filter responsible. "Nothing matches" leaves the reader
                  to work out which of three controls did it. */}
              {typeFilter === 'combo' && (
                <p className="text-xs text-gray-500 mt-1">
                  {w('noCombosYet', { combos: terms.combos.toLowerCase(), combo: terms.combo.toLowerCase() })}
                </p>
              )}
              {typeFilter === 'review' && (
                <p className="text-xs text-gray-500 mt-1">
                  {w('nothingReview')}
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-800/60">
                <tr>
                  <th className="px-3 py-2 text-start text-xs text-gray-400 font-medium">{w('item')}</th>
                  <th className="px-3 py-2 text-start text-xs text-gray-400 font-medium">{c('category')}</th>
                  <th className="px-3 py-2 text-end text-xs text-gray-400 font-medium">{c('price')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {paged.items.map(p => {
                  const draft = priceDrafts[p.id];
                  const dirty = draft !== undefined && Number(draft) !== Number(p.base_price);
                  return (
                    <tr
                      key={p.id}
                      className={`${selected === p.id ? 'bg-action-500/5' : 'hover:bg-gray-800/40'} transition-colors`}
                    >
                      <td className="px-3 py-2 cursor-pointer" onClick={() => setSelected(p.id)}>
                        <span className="text-white">{p.name}</span>
                        {isCombo(p) && (
                          <span className="ms-2 text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300">
                            {terms.combo.toLowerCase()}
                          </span>
                        )}
                        {needsReview.has(p.id) && (
                          <span className="ms-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            {w('reviewTag')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-400 cursor-pointer" onClick={() => setSelected(p.id)}>
                        {catName(p.category_id)}
                      </td>
                      <td className="px-3 py-2 text-end" dir="ltr">
                        {/* Inline, because price is the edit that happens most and
                            burying it behind a panel is what created a separate
                            Prices tab in the first place. */}
                        <input
                          type="number" min={0} step="0.01" inputMode="decimal"
                          value={draft ?? String(p.base_price ?? '')}
                          onChange={e => setPriceDrafts(d => ({ ...d, [p.id]: e.target.value }))}
                          onBlur={() => savePrice(p)}
                          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                          disabled={savingId === p.id || !!offline || !canPrices}
                          readOnly={!!offline || !canPrices}
                          className={`w-24 text-right tabular-nums bg-gray-900 border rounded px-2 py-1 text-white
                            ${dirty ? 'border-amber-500' : 'border-gray-700'} disabled:opacity-50`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {filtered.length > 0 && (
            <Pager paged={paged} noun="items" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
          )}
        </div>

        {/* ── Detail ───────────────────────────────────────────────────────── */}
        <div className="lg:col-span-2 border border-gray-800 rounded-xl p-4">
          {!sel ? (
            <p className="text-sm text-gray-500 text-center py-10">
              {w('selectItem')}
            </p>
          ) : offline || !canEdit ? (
            <SavedItemDetail
              product={sel}
              components={comboItems[sel.id] ?? []}
              currency={currency}
              catName={catName}
            />
          ) : (
            <ItemDetail
              product={sel}
              categories={categories}
              components={comboItems[sel.id] ?? []}
              currency={currency}
              catName={catName}
              food={terms.food}
              onSaved={load}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** A345: one item as this till has it saved — shown while the cloud is out of reach. Nothing here can be changed. */
function SavedItemDetail({
  product, components, currency, catName,
}: {
  product: Product;
  components: any[];
  currency: string;
  catName: (id: string | null) => string;
}) {
  const label = 'block text-xs text-gray-400 mb-1';
  const section = 'text-xs font-semibold text-gray-300 uppercase tracking-wide';
  const online = useOnlineLicence();   // A460: combos, choices and extras only with the online licence
  const w = useWords(CATALOGUE_WORKBENCH_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  return (
    <div className="space-y-4">
      <div>
        <p className={label}>{c('name')}</p>
        <p className="text-white">{product.name}</p>
      </div>
      <div>
        <p className={label}>{c('category')}</p>
        <p className="text-gray-300 text-sm">{catName(product.category_id)}</p>
      </div>
      <div>
        <p className={label}>{c('price')}</p>
        <p className="text-gray-300 text-sm tabular-nums" dir="ltr">{currency} {Number(product.base_price ?? 0).toLocaleString()}</p>
      </div>
      {product.description && (
        <div>
          <p className={label}>{c('description')}</p>
          <p className="text-gray-300 text-sm">{product.description}</p>
        </div>
      )}
      {online && (<>
      <div className="border-t border-gray-800 pt-3">
        <p className={section}>{w('comesWith')}</p>
        {components.length === 0 ? (
          <p className="text-xs text-gray-500 mt-1">{w('single')}</p>
        ) : (
          <ul className="mt-1 space-y-0.5">
            {components.map((part, i) => (
              <li key={i} className="text-sm text-gray-300"><span dir="ltr">{part.quantity ?? 1} ×</span> {part.name}</li>
            ))}
          </ul>
        )}
      </div>
      <p className="text-xs text-gray-400">{w('readOnlyOffline')}</p>
      </>)}
    </div>
  );
}

/**
 * One item's full picture: what it is, what it comes with, and how it varies.
 *
 * Read-only for Includes/Choices/Extras in this first pass — the aim was to end
 * the four-tab hunt, and showing a combo's contents beside its price already does
 * that. Editing them here comes with the choices/upgrades rework, which needs the
 * data cleanup the owner's answers implied.
 */
function ItemDetail({
  product, categories, components, currency, catName, food, onSaved,
}: {
  product: Product;
  categories: Category[];
  components: any[];
  currency: string;
  catName: (id: string | null) => string;
  /** A573: a shop has no kitchen — the description help says "the packing ticket", not "kitchen". */
  food: boolean;
  onSaved: () => void;
}) {
  const [name, setName] = useState(product.name);
  const [nameSecond, setNameSecond] = useState(product.name_second ?? '');   // multilingual phase 3
  const { second, t } = useI18n();
  const [categoryId, setCategoryId] = useState(product.category_id ?? '');
  const [description, setDescription] = useState(product.description ?? '');
  const [modifiers, setModifiers] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const online = useOnlineLicence();   // A460: combos, choices and extras only with the online licence
  const [msg, setMsg] = useState('');
  const w = useWords(CATALOGUE_WORKBENCH_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);

  useEffect(() => {
    setName(product.name);
    setNameSecond(product.name_second ?? '');
    setCategoryId(product.category_id ?? '');
    setDescription(product.description ?? '');
    setMsg('');
    posApi.manage.listModifierGroups(product.id).then(setModifiers).catch(() => setModifiers([]));
  }, [product.id, product.name, product.name_second, product.category_id, product.description]);

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      await posApi.manage.updateProduct(product.id, {
        name: name.trim(),
        // Multilingual phase 3: sent only while a second language is in force (blank clears it) — never cleared by a POS
        // that has none.
        ...(second ? { name_second: nameSecond.replace(/\s+/g, ' ').trim() || null } : {}),
        category_id: categoryId || null,
        description: description.trim() || null,
      });
      setMsg(w('saved'));
      onSaved();
    } catch (e: any) {
      setMsg(e?.message ?? w('couldNotSave'));
    } finally { setBusy(false); }
  };

  const input = 'w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm';
  const label = 'block text-xs text-gray-400 mb-1';
  const section = 'text-xs font-semibold text-gray-300 uppercase tracking-wide';

  return (
    <div className="space-y-4">
      <div>
        <label className={label}>{c('name')}</label>
        <input value={name} onChange={e => setName(e.target.value)} className={input} />
      </div>

      {second && (
        <div>
          <label className={label}>{t('product.secondName.label', { language: t(`lang.name.${second}` as MessageKey) })}</label>
          <input value={nameSecond} onChange={e => setNameSecond(e.target.value)} dir={dirOf(second)} lang={second}
            maxLength={120} data-testid="workbench-name-second"
            placeholder={name.trim() ? t('product.secondName.placeholder', { name: name.trim() }) : ''} className={input} />
          <p className="text-[11px] text-gray-500 mt-1">{t('product.secondName.hint', { language: t(`lang.name.${second}` as MessageKey) })}</p>
        </div>
      )}

      <div>
        <label className={label}>{c('category')}</label>
        <select value={categoryId} onChange={e => setCategoryId(e.target.value)} className={input}>
          <option value="">{w('uncategorised')}</option>
          {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
        </select>
        <p className="text-[11px] text-gray-500 mt-1">
          {w('categoryPrints')}
        </p>
      </div>

      <div>
        <label className={label}>{c('description')}</label>
        <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} className={input} />
        <p className="text-[11px] text-gray-500 mt-1">
          {food ? w('shownOnFood') : w('shownOnShop')}
        </p>
      </div>

      <button
        onClick={save}
        disabled={busy}
        className="w-full bg-action-600 hover:bg-action-500 disabled:bg-gray-700 text-white
                   rounded-lg py-2 text-sm font-medium transition-colors"
      >
        {busy ? w('saving') : w('saveDetails')}
      </button>
      {msg && <p className="text-xs text-gray-400">{msg}</p>}

      {online && <div className="border-t border-gray-800 pt-3 space-y-3" data-testid="premium-choices">
        <div>
          <p className={section}>{w('comesWith')}</p>
          {components.length === 0 ? (
            <p className="text-xs text-gray-500 mt-1">{w('single')}</p>
          ) : (
            <ul className="mt-1 space-y-0.5">
              {components.map((part, i) => (
                <li key={i} className="text-sm text-gray-300">
                  <span dir="ltr">{part.quantity ?? 1} ×</span> {part.name}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className={section}>{w('choicesUpgrades')}</p>
          <div className="mt-1">
            <ChoicesEditor productId={product.id} currency={currency} onChanged={onSaved} />
          </div>
        </div>

        <div>
          <p className={section}>{w('extras')}</p>
          {modifiers.length === 0 ? (
            <p className="text-xs text-gray-500 mt-1">{w('none')}</p>
          ) : modifiers.map(g => (
            <div key={g.id} className="mt-1">
              <p className="text-sm text-gray-300">{g.name}</p>
              <p className="text-xs text-gray-500">
                {(g.options ?? []).map((o: any) =>
                  Number(o.price) ? `${o.name} +${o.price}` : o.name,
                ).join(' · ')}
              </p>
            </div>
          ))}
        </div>
      </div>}

      <p className="text-[11px] text-gray-600">
        {currency} · {catName(product.category_id)}
      </p>
    </div>
  );
}
