import { useEffect, useMemo, useState, useRef, Fragment, lazy, Suspense } from 'react';
import { api } from '../../lib/api';
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_PRODUCTS_WORDS } from '@zaptill/core/words/office/catalogue/products';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { businessTerms, isFoodService } from '@zaptill/core/businessTerms';
import { useBusiness } from '../../context/BusinessContext';
import { uploadImage } from '../../lib/upload';
import type { Product, Category } from '../../types';
import VariantsDrawer from './VariantsDrawer';
import { isNativeApp } from '../../lib/config';   // Android owner phone → the native Menu (rows + action sheet)
import ProductsPhone from './ProductsPhone';
// A469: the menu import (and its ~400 KB spreadsheet reader) loads only when it is opened.
const MenuUpload = lazy(() => import('./MenuUpload'));
import BulkImageUpload from './BulkImageUpload';
import BulkPriceEditor from './BulkPriceEditor';
import RecipeDrawer from './RecipeDrawer';
import ConfirmModal, { useConfirm } from '../../components/ConfirmModal';
import Sheet from '../../components/Sheet';   // bottom sheet on the phone, centred card on web/desktop
import { ProductTableSkeleton } from '../pos/cashier/POSSkeletons';
import { cleanShowDays } from '@zaptill/core/productDays';
import { DESK, useRowMore, ViewMore, MoreRow } from '../../components/RowMore';   // A464
import { money, pct } from '../../lib/format';
import Pager, { usePageSize } from '../../components/Pager';   // A472
import { paginate, groupDigits } from '@zaptill/core/paginate';
import { nextInStoreCodes } from '@zaptill/core/barcode';   // A571
import GenerateBarcodes from './GenerateBarcodes';      // A571
import PlatformPriceFields, { platformDraftOf, savePlatformPrices, usePlatformsTaken, type PlatformPriceDraft } from './PlatformPriceFields';   // A619
import { useNavigate } from 'react-router-dom';
import SecondNameField, { secondNamePayload, useSecondLanguageName } from './SecondNameField';   // multilingual phase 3

const EMPTY_FORM = {
  name: '',
  name_second: '',   // multilingual phase 3: the name in the second language ('' = English)
  description: '',
  base_price: '',
  cost_price: '',
  category_id: '',
  track_stock: true,
  status: 'active' as 'active' | 'inactive',
  tax_type: 'B',
  kra_item_class_code: '',
  sold_by: 'each',
  is_fuel: false,
  fuel_unit: 'L',
  show_days: [] as number[],   // 0.6.31: [] = every day
  barcode: '',   // A571: any format a scanner reads; "Generate" gives an in-store EAN-13
  plu_code: '',     // A577: the item's code on a weighing scale's label (its PLU)
  unit_label: 'kg', // A577: a weighed item shown in kg or g (priced per kg either way)
};

export default function ProductsPage() {
  const { business } = useBusiness();
  usePageLanguage();
  const w = useWords(CATALOGUE_PRODUCTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  // A573 + multilingual phase 4: the business type's words, in the person's language (shown only)
  const terms = businessTerms(business?.type, useWords(TERMS_WORDS));
  const term = (k: 'products' | 'product') => terms[k];
  const lower = (k: 'products' | 'product') => terms[k].toLowerCase();
  const DAYS = [w('sun'), w('mon'), w('tue'), w('wed'), w('thu'), w('fri'), w('sat')];
  const daysLabel = (d: number[]) => { const x = cleanShowDays(d); return x ? x.map((n) => DAYS[n]).join(', ') : w('everyDay'); };
  const [confirmState, showConfirm, closeConfirm] = useConfirm();
  const more = useRowMore();   // A464: a phone shows select, Product, Price and the actions
  const { second } = useSecondLanguageName();   // multilingual phase 3: the second language in force (null = none)
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  // A619: the item's own delivery platform prices (blank = the platform's uplift), and as they were when opened.
  const [platformDraft, setPlatformDraft] = useState<PlatformPriceDraft>({});
  const [platformBefore, setPlatformBefore] = useState<PlatformPriceDraft>({});
  const platformsTaken = usePlatformsTaken();
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  // A561: Analytics' "Set cost" links open this page searched for the item (?q=) or with Set costs open (?costs=1)
  const [search, setSearch] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('q') ?? '' : ''));
  const openCostsOnLoad = useRef(typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('costs') === '1');
  const [filterCategory, setFilterCategory] = useState('');
  // A472: the list in pages. The size is remembered in this browser; the page resets when the search or category changes.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize('swiftpos.pageSize.products');
  const [drawerProduct, setDrawerProduct] = useState<Product | null>(null);
  const [recipeProduct, setRecipeProduct] = useState<Product | null>(null);
  const [productRecipes, setProductRecipes] = useState<Set<string>>(new Set());
  // A625: per-branch menu — the business's branches, which branches each product is OFF the menu at, and this edit's draft.
  const [branches, setBranches] = useState<{ id: string; name: string; is_main?: boolean }[]>([]);
  const [hiddenMap, setHiddenMap] = useState<Record<string, string[]>>({});
  const [hiddenDraft, setHiddenDraft] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Bulk cost editor ────────────────────────────────────────────────────────
  const [showBulkCost, setShowBulkCost] = useState(false);
  const [showBulkPrice, setShowBulkPrice] = useState(false);
  const [bulkPriceIds, setBulkPriceIds] = useState<string[] | null>(null); // null = category mode
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editPriceId, setEditPriceId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState('');
  const [flash, setFlash] = useState('');
  const priceCancel = useRef(false);
  const [showMenuUpload, setShowMenuUpload] = useState(false);
  const [showBulkImages, setShowBulkImages] = useState(false);
  const [bulkCosts, setBulkCosts] = useState<Record<string, string>>({});
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkResult, setBulkResult] = useState('');
  const [showGenerate, setShowGenerate] = useState(false);   // A571
  const [genBusy, setGenBusy] = useState(false);
  const navigate = useNavigate();

  const openBulkCost = () => {
    const seed: Record<string, string> = {};
    for (const p of products) seed[p.id] = (p as any).cost_price != null ? String((p as any).cost_price) : '';
    setBulkCosts(seed);
    setBulkResult('');
    setShowBulkCost(true);
  };

  const saveBulkCost = async () => {
    // Send only rows whose cost actually changed from what's stored.
    const items = products
      .map(p => {
        const cur  = (p as any).cost_price != null ? String((p as any).cost_price) : '';
        const next = (bulkCosts[p.id] ?? '').trim();
        if (next === cur) return null;
        return { id: p.id, cost_price: next === '' ? null : (parseFloat(next) || 0) };
      })
      .filter(Boolean) as { id: string; cost_price: number | null }[];
    if (!items.length) { setShowBulkCost(false); return; }
    setBulkSaving(true); setBulkResult('');
    try {
      const r = await api.patch<{ updated: number; skipped: number; errors: { id: string; error: string }[] }>(
        '/api/products/bulk-cost/by-ids', { items });
      await fetchAll();
      if (r?.errors?.length) setBulkResult(w('savedSomeFailed', { updated: r.updated, failed: r.errors.length }));
      else setShowBulkCost(false);
    } catch (e: any) {
      setBulkResult(e.message ?? w('saveFailed'));
    } finally {
      setBulkSaving(false);
    }
  };

  // ── Row selection (for row-level bulk price) ────────────────────────────────
  const toggleRow = (id: string) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const clearSelection = () => setSelectedIds(new Set());

  const bulkTrack = async (track: boolean) => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    try {
      await api.patch('/api/products/bulk-track/by-ids', { ids, track_stock: track });
      clearSelection();
      await fetchAll();
    } catch (e: any) {
      alert(e?.message ?? w('couldNotUpdateTracking'));
    }
  };

  const fetchAll = async () => {
    if (!business) return;
    const [prods, cats, avail] = await Promise.all([
      api.get<Product[]>('/api/products'),
      api.get<Category[]>('/api/categories'),
      api.get<{ branches: { id: string; name: string; is_main?: boolean }[]; hidden: Record<string, string[]> }>('/api/products/branch-availability').catch(() => null),   // A625
    ]);
    setProducts(prods ?? []);
    setCategories(cats ?? []);
    if (avail) { setBranches(avail.branches ?? []); setHiddenMap(avail.hidden ?? {}); }   // A625
    setLoading(false);

    // Load which products have recipes (for the 🧂 badge)
    try {
      const allRecipes = await api.get<{ product_id: string }[]>('/api/recipes');
      setProductRecipes(new Set((allRecipes ?? []).map((r: any) => r.product_id)));
    } catch { /* non-critical */ }
  };

  useEffect(() => { fetchAll(); }, [business]);
  // A561: ?costs=1 — open Set costs once the products are in
  useEffect(() => {
    if (!openCostsOnLoad.current || loading || !products.length) return;
    openCostsOnLoad.current = false;
    openBulkCost();
  }, [loading, products]); // eslint-disable-line react-hooks/exhaustive-deps

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setHiddenDraft(new Set());   // A625: a new product is on every branch's menu
    setPlatformDraft({}); setPlatformBefore({});   // A619
    setImageFile(null);
    setImagePreview(null);
    setError('');
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setHiddenDraft(new Set(hiddenMap[p.id] ?? []));   // A625: the branches it is currently off the menu at
    setForm({
      name: p.name,
      name_second: p.name_second ?? '',
      description: p.description ?? '',
      base_price: String(p.base_price),
      cost_price: (p as any).cost_price != null ? String((p as any).cost_price) : '',
      category_id: p.category_id ?? '',
      track_stock: p.track_stock,
      status: p.status,
      tax_type: (p as any).tax_type ?? 'B',
      kra_item_class_code: (p as any).kra_item_class_code ?? '',
      sold_by: (p as any).sold_by ?? 'each',
      is_fuel: (p as any).is_fuel ?? false,
      fuel_unit: (p as any).fuel_unit ?? 'L',
      show_days: cleanShowDays((p as any).show_days) ?? [],
      barcode: p.barcode ?? '',
      plu_code: (p as any).plu_code ?? '',                              // A577
      unit_label: (p as any).unit_label === 'g' ? 'g' : 'kg',          // A577
    });
    setPlatformDraft(platformDraftOf((p as any).platform_prices)); setPlatformBefore(platformDraftOf((p as any).platform_prices));   // A619
    setImageFile(null);
    setImagePreview(p.image_url);
    setError('');
    setShowModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  // A571: an existing product gets its code from the cloud at once (conditional — never over one typed meanwhile); a new
  // product the next free in-store code, checked again for clashes when it is saved.
  const generateOne = async () => {
    if (form.barcode.trim()) return;
    setGenBusy(true); setError('');
    try {
      if (editing) {
        const r = await api.post<{ assigned: { id: string; barcode: string }[] }>('/api/products/barcodes/generate', { product_ids: [editing.id] });
        const got = r.assigned.find((a) => a.id === editing.id);
        if (got) { setForm(f => ({ ...f, barcode: got.barcode })); await fetchAll(); }
        else setError(w('barcodeOnCloud'));
      } else {
        const [code] = nextInStoreCodes(products.map(p => p.barcode), 1);
        setForm(f => ({ ...f, barcode: code }));
      }
    } catch (e: any) { setError(e.message); }
    setGenBusy(false);
  };

  const handleSave = async () => {
    // A257: surface the reason instead of a silent no-op on an empty name.
    if (!form.name.trim()) { setError(w('nameRequired')); return; }
    if (!business) return;
    setSaving(true);
    setError('');

    let image_url = editing?.image_url ?? null;

    if (imageFile) {
      setUploading(true);
      try {
        image_url = await uploadImage(imageFile);
      } catch (e: any) {
        setError(w('imageUploadFailed', { error: e.message }));
        setSaving(false);
        setUploading(false);
        return;
      }
      setUploading(false);
    }

    const payload = {
      name: form.name.trim(),
      ...secondNamePayload(second, form.name_second),   // multilingual phase 3: sent only while a second language is in force
      description: form.description.trim() || null,
      base_price: parseFloat(form.base_price) || 0,
      cost_price: form.cost_price !== '' ? (parseFloat(form.cost_price) || 0) : null,
      category_id: form.category_id || null,
      track_stock: form.track_stock,
      status: form.status,
      image_url,
      tax_type: form.tax_type,
      kra_item_class_code: form.kra_item_class_code.trim() || null,
      sold_by: form.is_fuel ? 'volume' : form.sold_by,
      is_fuel: form.is_fuel,
      fuel_unit: form.is_fuel ? (form.fuel_unit || 'L') : null,
      show_days: cleanShowDays(form.show_days) ?? null,   // 0.6.31: none or all seven = every day
      barcode: form.barcode.trim() || null,   // A571
      plu_code: form.plu_code.trim() || null,   // A577: the scale code (any item may have one)
      ...(form.sold_by === 'weight' && !form.is_fuel ? { unit_label: form.unit_label === 'g' ? 'g' : 'kg' } : {}),   // A577
    };

    try {
      let savedId = editing?.id ?? '';
      if (editing) {
        await api.patch(`/api/products/${editing.id}`, payload);
      } else {
        savedId = (await api.post<{ id?: string }>('/api/products', payload))?.id ?? '';
      }
      // A619: the item's own platform prices, through their own route (the item is saved whatever happens to them).
      const platformError = savedId ? await savePlatformPrices(savedId, platformDraft, platformBefore, w) : '';
      // A625: the item's per-branch availability — the branches it is off the menu at (the item is saved whatever happens here).
      if (savedId && branches.length > 1) {
        try { await api.put(`/api/products/${savedId}/branches`, { hidden: [...hiddenDraft] }); } catch { /* non-critical */ }
      }
      await fetchAll();
      setSaving(false);
      if (platformError) { setError(platformError); return; }
      setShowModal(false);
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  };

  // Transient toast for inline edits.
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(''), 2500);
    return () => clearTimeout(t);
  }, [flash]);

  // Inline price edit: optimistic, reverts on failure. Partial PATCH — touches
  // base_price only, leaving every other field alone.
  const savePrice = async (p: Product) => {
    if (priceCancel.current) { priceCancel.current = false; setEditPriceId(null); return; }
    const raw = priceDraft.trim();
    setEditPriceId(null);
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < 0) { setFlash(w('enterValidPrice')); return; }
    if (n === Number(p.base_price)) return;
    const prev = p.base_price;
    setProducts(cur => cur.map(x => x.id === p.id ? { ...x, base_price: n } : x));
    try {
      await api.patch(`/api/products/${p.id}`, { base_price: n });
      setFlash(`${p.name} → ${money(n, currency)}`);
    } catch (e: any) {
      setProducts(cur => cur.map(x => x.id === p.id ? { ...x, base_price: prev } : x));
      setFlash(e?.message ?? w('priceUpdateFailed'));
    }
  };

  const toggleStatus = async (p: Product) => {
    await api.patch(`/api/products/${p.id}`, {
      status: p.status === 'active' ? 'inactive' : 'active',
    });
    await fetchAll();
  };

  const handleDelete = async (id: string) => {
    showConfirm({
      title: w('deleteTitle'),
      message: w('deleteMessage'),
      intent: 'destructive',
      confirmLabel: c('delete'),
      onConfirm: async () => {
        await api.delete(`/api/products/${id}`);
        await fetchAll();
      },
    });
  };

  const filtered = useMemo(() => products.filter(p => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCategory ? p.category_id === filterCategory : true;
    return matchSearch && matchCat;
  }), [products, search, filterCategory]);

  // A472: one page of the filtered list. A new search or category starts at page 1; an edit, save or delete keeps the
  // page — clamped, so deleting the last item of the last page shows the page before it. "Select all" still means
  // every FILTERED product, on every page; "Select this page" is the page shown.
  useEffect(() => { setPage(1); }, [search, filterCategory]);
  const paged = paginate(filtered, page, pageSize);
  useEffect(() => { if (paged.page !== page) setPage(paged.page); }, [paged.page, page]);
  const allSelected = filtered.length > 0 && filtered.every(p => selectedIds.has(p.id));
  const pageSelected = paged.items.length > 0 && paged.items.every(p => selectedIds.has(p.id));
  const selectPage = () => setSelectedIds(prev => { const next = new Set(prev); for (const p of paged.items) next.add(p.id); return next; });

  const currency = business?.currency ?? 'KES';

  // Vertical gating: recipes are restaurant/café only; variants are hidden for
  // petrol; fuel fields show only for petrol stations.
  const bizType = business?.type ?? '';
  const isFood = bizType === 'restaurant' || bizType === 'cafe';
  const isPetrol = bizType === 'petrol_station';
  const matrixName = isFoodService(bizType) ? w('matrixFood') : w('matrixShop');   // A575: the matrix report's name per type

  return (
    <div>
      {/* Android owner phone → the native Menu (rows + action sheet). The edit modal and the Variants / Recipe drawers
          below stay mounted for BOTH, so every action runs the one implementation. Web and desktop keep the table. */}
      {isNativeApp() ? (
        <ProductsPhone
          products={filtered}
          categories={categories}
          currency={currency}
          search={search} setSearch={setSearch}
          filterCategory={filterCategory} setFilterCategory={setFilterCategory}
          productRecipes={productRecipes}
          isFood={isFood} isPetrol={isPetrol}
          termProducts={term('products')} termProduct={term('product')}
          onAdd={openNew} onEdit={openEdit} onDelete={handleDelete}
          onVariants={setDrawerProduct} onRecipe={setRecipeProduct}
          onToggleStatus={toggleStatus}
        />
      ) : (
      <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">{term('products')}<span className="text-[10px] font-medium text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-2 py-0.5 ms-2 align-middle">{c('allBranches')}</span></h1>
          <p className="text-gray-400 text-sm mt-0.5">{w('productsN', { count: products.length })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowMenuUpload(true)} className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
            {isFood ? w('menuUpload') : w('productUpload')}
          </button>
          <button onClick={() => setShowBulkImages(true)} className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
            {w('bulkImages')}
          </button>
          <button onClick={() => { setBulkPriceIds(null); setShowBulkPrice(true); }} className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
            {w('bulkPrice')}
          </button>
          <button onClick={openBulkCost} className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
            {w('setCosts')}
          </button>
          {/* A571: in-store barcodes for products without one, and labels for any printer. A shop's feature — a restaurant
              or café doesn't label goods, so these are hidden for food-service (same as the sidebar's Print labels). */}
          {!isFood && (
            <>
              <button onClick={() => setShowGenerate(true)} className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
                {w('generateBarcodes')}
              </button>
              <button onClick={() => navigate(`/dashboard/products/labels${selectedIds.size ? `?ids=${Array.from(selectedIds).join(',')}` : ''}`)}
                className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-4 py-2 rounded-lg text-sm transition-colors">
                {w('printLabels')}
              </button>
            </>
          )}
          <button onClick={openNew} className="bg-swift hover:bg-swift-light text-gray-950 font-semibold px-4 py-2 rounded-lg text-sm transition-colors">
            {w('newProduct')}
          </button>
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 mb-4 bg-swift/10 border border-swift/30 rounded-lg px-4 py-2">
          <span className="text-sm text-swift-text font-medium">{w('selectedN', { count: selectedIds.size })}</span>
          <button
            onClick={() => { setBulkPriceIds(Array.from(selectedIds)); setShowBulkPrice(true); }}
            className="bg-swift hover:bg-swift-light text-gray-950 font-semibold px-3 py-1.5 rounded-lg text-sm transition-colors">
            {w('changePrice')}
          </button>
          <button
            onClick={() => bulkTrack(true)}
            className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-3 py-1.5 rounded-lg text-sm transition-colors">
            {w('trackStock')}
          </button>
          <button
            onClick={() => bulkTrack(false)}
            className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-3 py-1.5 rounded-lg text-sm transition-colors">
            {w('untrack')}
          </button>
          <button onClick={clearSelection} className="text-sm text-gray-400 hover:text-white ms-auto">{c('clear')}</button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <input
          type="text"
          placeholder={w('searchWhat', { what: lower('products') })}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 text-white placeholder-gray-600 text-sm focus:outline-none focus:border-swift transition-colors w-full sm:w-64"
        />
        <select
          value={filterCategory}
          onChange={e => setFilterCategory(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-lg px-4 py-2 text-white text-sm focus:outline-none focus:border-swift transition-colors"
        >
          <option value="">{w('allCategories')}</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {/* A472: with more than one page, choose the page shown or every filtered product. */}
        {!loading && paged.pages > 1 && (
          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            <button type="button" data-testid="select-page" onClick={selectPage} disabled={pageSelected}
              className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              {w('selectThisPage', { count: paged.items.length })}
            </button>
            <button type="button" data-testid="select-all-filtered" onClick={() => setSelectedIds(new Set(filtered.map(p => p.id)))} disabled={allSelected}
              className="bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
              {w('selectAllN', { count: groupDigits(filtered.length) })}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <ProductTableSkeleton />
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-gray-500">
          <p className="text-lg">{w('noProductsFound')}</p>
          <p className="text-sm mt-1">{products.length === 0 ? w('createFirst') : w('tryDifferentSearch')}</p>
        </div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          {/* A318: the card clips (rounded corners); the TABLE scrolls. Long descriptions (Family Meals)
              widen the Product column, and with only the clip, Edit/Delete were pushed past the card
              edge with no way to reach them. Same pattern as Reports / Webhooks / Manager tables. */}
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-800 text-start">
                <th className="px-4 py-3 w-10">
                  <input
                    type="checkbox"
                    aria-label={w('selectAllN', { count: groupDigits(filtered.length) })}
                    title={w('selectAllEveryPage', { count: groupDigits(filtered.length) })}
                    checked={allSelected}
                    ref={el => { if (el) el.indeterminate = filtered.some(p => selectedIds.has(p.id)) && !allSelected; }}
                    onChange={e => setSelectedIds(e.target.checked ? new Set(filtered.map(p => p.id)) : new Set())}
                  />
                </th>
                <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider">{w('product')}</th>
                <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{c('category')}</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider">{c('price')}</th>
                <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{c('cost')}</th>
                <th className={`px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider ${DESK}`}>{c('status')}</th>
                <th className="px-4 py-3 text-xs text-gray-500 font-medium uppercase tracking-wider sticky end-0 bg-gray-900"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {paged.items.map(p => (
                <Fragment key={p.id}>
                <tr className={`hover:bg-gray-800/50 transition-colors ${selectedIds.has(p.id) ? 'bg-gray-800/40' : ''}`}>
                  <td className="px-4 py-3">
                    <input type="checkbox" aria-label={w('selectName', { name: p.name })} checked={selectedIds.has(p.id)} onChange={() => toggleRow(p.id)} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {p.image_url ? (
                        <img src={p.image_url} alt={p.name} className="w-9 h-9 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-gray-800 flex items-center justify-center text-gray-500 flex-shrink-0 text-xs">{w('noImage')}</div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-white text-sm font-medium">{p.name}</p>
                          {p.has_variants && (
                            <span className="text-xs bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.5 rounded">{w('variants')}</span>
                          )}
                          {p.has_modifiers && (
                            <span className="text-xs bg-purple-500/10 text-purple-400 border border-purple-500/20 px-1.5 py-0.5 rounded">{w('modifiers')}</span>
                          )}
                        </div>
                        {p.description && <p className="text-gray-500 text-xs truncate max-w-xs">{p.description}</p>}
                        <ViewMore open={more.isOpen(String(p.id))} onClick={() => more.toggle(String(p.id))} />
                      </div>
                    </div>
                  </td>
                  <td className={`px-4 py-3 ${DESK}`}>
                    {p.categories ? (
                      <span className="text-xs text-gray-300">{p.categories.name}</span>
                    ) : (
                      <span className="text-xs text-gray-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {editPriceId === p.id ? (
                      <input
                        type="number"
                        autoFocus
                        value={priceDraft}
                        onChange={e => setPriceDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                          if (e.key === 'Escape') { priceCancel.current = true; e.currentTarget.blur(); }
                        }}
                        onBlur={() => savePrice(p)}
                        className="w-24 bg-gray-800 border border-swift rounded px-2 py-1 text-white text-sm focus:outline-none"
                      />
                    ) : (
                      <button
                        onClick={() => { setEditPriceId(p.id); setPriceDraft(String(p.base_price)); }}
                        title={w('clickToEditPrice')}
                        dir="ltr"
                        className="text-white hover:text-swift-text-hover decoration-dotted hover:underline"
                      >
                        {money(p.base_price, currency)}
                      </button>
                    )}
                  </td>
                  <td className={`px-4 py-3 text-sm ${DESK}`}>
                    {(p as any).cost_price != null
                      ? <span className="text-gray-300">{money((p as any).cost_price, currency)}</span>
                      : <span className="text-amber-500/70 text-xs">{w('noCost')}</span>}
                  </td>
                  <td className={`px-4 py-3 ${DESK}`}>
                    <span className={`text-xs px-2 py-1 rounded-full ${p.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'}`}>
                      {p.status === 'active' ? w('statusActive') : w('statusInactive')}
                    </span>
                  </td>
                  {/* A318: actions pinned to the right edge of the scroller, so Edit/Delete are on screen
                      as rendered at any width — not only after a sideways scroll whose bar sits at the
                      bottom of a 69-row table. Opaque background so scrolled cells pass beneath it. */}
                  <td className="px-4 py-3 sticky end-0 bg-gray-900 shadow-[-8px_0_8px_-8px_rgba(0,0,0,0.6)]">
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 sm:gap-2 justify-end sm:whitespace-nowrap max-w-[10rem] sm:max-w-none ms-auto">
                      {!isPetrol && (
                        <button
                          onClick={() => setDrawerProduct(p)}
                          className="text-xs text-swift-text hover:text-swift-text-hover px-2 py-1 rounded hover:bg-gray-700 transition-colors"
                        >
                          {w('variants')}
                        </button>
                      )}
                      {isFood && (
                        <button
                          onClick={() => setRecipeProduct(p)}
                          className={`text-xs px-2 py-1 rounded hover:bg-gray-700 transition-colors ${
                            productRecipes.has(p.id) ? 'text-swift-text hover:text-swift-text-hover' : 'text-gray-400 hover:text-white'
                          }`}
                        >
                          {productRecipes.has(p.id) ? `🧂 ${w('recipe')}` : w('recipe')}
                        </button>
                      )}
                      <button onClick={() => toggleStatus(p)} className="text-xs text-gray-400 hover:text-white px-2 py-1 rounded hover:bg-gray-700 transition-colors">
                        {p.status === 'active' ? w('disable') : w('enable')}
                      </button>
                      <button onClick={() => openEdit(p)} className="text-xs text-gray-400 hover:text-white px-2 py-1 rounded hover:bg-gray-700 transition-colors">
                        {c('edit')}
                      </button>
                      <button onClick={() => handleDelete(p.id)} className="text-xs text-red-400 hover:text-red-300 px-2 py-1 rounded hover:bg-gray-700 transition-colors">
                        {c('delete')}
                      </button>
                    </div>
                  </td>
                </tr>
                <MoreRow open={more.isOpen(String(p.id))} colSpan={4} items={[
                  [c('category'), p.categories ? p.categories.name : '—'],
                  [c('cost'), (p as any).cost_price != null
                    ? <span className="text-gray-300">{money((p as any).cost_price, currency)}</span>
                    : <span className="text-amber-500/70 text-xs">{w('noCost')}</span>],
                  [c('status'), <span className={`text-xs px-2 py-1 rounded-full ${p.status === 'active' ? 'bg-green-500/10 text-green-400' : 'bg-gray-700 text-gray-400'}`}>
                      {p.status === 'active' ? w('statusActive') : w('statusInactive')}
                    </span>],
                ]} />
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
          <Pager paged={paged} noun="products" onPage={setPage} onSize={n => { setPageSize(n); setPage(1); }} />
        </div>
      )}
      </div>
      )}

      {/* Variants Drawer */}
      {drawerProduct && (
        <VariantsDrawer
          product={drawerProduct}
          onClose={() => setDrawerProduct(null)}
          onUpdated={fetchAll}
        />
      )}

      {recipeProduct && (
        <RecipeDrawer
          product={recipeProduct}
          onClose={() => { setRecipeProduct(null); fetchAll(); }}
        />
      )}

      {/* Product Modal */}
      {showModal && (
        <Sheet onClose={() => setShowModal(false)} maxWidth="md" panelClassName="bg-gray-900 border border-gray-800 p-6 space-y-4">
            <h2 className="text-white font-semibold text-lg">{editing ? w('editWhat', { what: lower('product') }) : w('newWhat', { what: lower('product') })}</h2>

            {/* Image upload */}
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('image')}</label>
              <div
                onClick={() => fileRef.current?.click()}
                className="w-full h-32 bg-gray-800 border border-gray-700 border-dashed rounded-lg flex items-center justify-center cursor-pointer hover:border-swift transition-colors overflow-hidden"
              >
                {imagePreview ? (
                  <img src={imagePreview} alt={w('preview')} className="w-full h-full object-cover rounded-lg" />
                ) : (
                  <div className="text-center">
                    <p className="text-gray-500 text-sm">{w('clickToUpload')}</p>
                    <p className="text-gray-600 text-xs mt-0.5">{w('imageHint')}</p>
                  </div>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{c('name')}</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder={isPetrol ? w('egPetrol') : isFood ? w('egFood') : w('egProduct')}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
              />
            </div>

            <SecondNameField value={form.name_second} onChange={(v) => setForm(f => ({ ...f, name_second: v }))}
              englishName={form.name} testId="product-name-second" />

            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{c('description')} <span className="text-gray-600">({c('optional')})</span></label>
              <textarea
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder={w('shortDescription')}
                rows={2}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">
                  {form.is_fuel ? w('pricePerUnit', { unit: form.fuel_unit || 'L', currency }) : form.sold_by === 'weight' ? w('pricePerKg', { currency }) : w('priceIn', { currency })}
                </label>
                <input
                  type="number"
                  value={form.base_price}
                  onChange={e => setForm(f => ({ ...f, base_price: e.target.value }))}
                  placeholder="0"
                  min="0"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">
                  {w('costIn', { currency })} <span className="text-gray-600">{w('forMargin')}</span>
                </label>
                <input
                  type="number"
                  value={form.cost_price}
                  onChange={e => setForm(f => ({ ...f, cost_price: e.target.value }))}
                  placeholder="0"
                  min="0"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                />
                {form.base_price && form.cost_price && parseFloat(form.base_price) > 0 && (
                  <p className="text-[11px] text-gray-500 mt-1">
                    {w('marginIs', { pct: pct(((parseFloat(form.base_price) - parseFloat(form.cost_price)) / parseFloat(form.base_price)) * 100, 0) })}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">{c('category')}</label>
                <select
                  value={form.category_id}
                  onChange={e => setForm(f => ({ ...f, category_id: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-swift transition-colors"
                >
                  <option value="">{w('none')}</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>

            {/* A571: the barcode — scanned, typed (any format) or generated (an in-store EAN-13, never over one) */}
            <div>
              <label className="block text-sm text-gray-400 mb-1.5">{w('barcode')}</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.barcode}
                  onChange={e => setForm(f => ({ ...f, barcode: e.target.value }))}
                  placeholder={w('barcodePlaceholder')}
                  maxLength={64}
                  data-testid="product-barcode"
                  className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                />
                <button type="button" disabled={!!form.barcode.trim() || genBusy} onClick={generateOne}
                  title={form.barcode.trim() ? w('hasBarcode') : w('giveBarcode')}
                  className="bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-200 font-medium px-3 py-2 rounded-lg text-sm transition-colors">
                  {w('generate')}
                </button>
              </div>
            </div>

            {/* KRA eTIMS tax classification */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">{w('kraTaxType')}</label>
                <select
                  value={form.tax_type}
                  onChange={e => setForm(f => ({ ...f, tax_type: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-swift transition-colors"
                >
                  <option value="A">{w('taxA')}</option>
                  <option value="B">{w('taxB')}</option>
                  <option value="C">{w('taxC')}</option>
                  <option value="D">{w('taxD')}</option>
                  <option value="E">{w('taxE')}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1.5">{w('kraItemClass')}</label>
                <input
                  type="text"
                  value={form.kra_item_class_code}
                  onChange={e => setForm(f => ({ ...f, kra_item_class_code: e.target.value }))}
                  placeholder={w('egCode', { code: '50161509' })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white placeholder-gray-600 focus:outline-none focus:border-swift transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setForm(f => ({ ...f, track_stock: !f.track_stock }))}
                className={`w-10 h-5 rounded-full transition-colors relative ${form.track_stock ? 'bg-swift-strong' : 'bg-gray-700'}`}
              >
                <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${form.track_stock ? 'start-5' : 'start-0.5'}`} />
              </button>
              <label className="text-sm text-gray-400">{w('trackStockFor')}</label>
            </div>

            {/* A619: the item's own Glovo / Uber Eats / Bolt Food price — only when the business takes a platform. */}
            {!form.is_fuel && <PlatformPriceFields platforms={platformsTaken} value={platformDraft} onChange={setPlatformDraft} currency={currency} />}

            {/* 0.6.31: show on the POS grid / QR menu only on chosen days. Still sold any day — a search finds it. */}
            <div data-testid="show-days">
              <label className="block text-sm text-gray-400 mb-1.5">{w('showOnPosOn')}</label>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map((label, day) => {
                  const on = form.show_days.includes(day);
                  return (
                    <button key={label} type="button"
                      onClick={() => setForm(f => ({ ...f, show_days: on ? f.show_days.filter(d => d !== day) : [...f.show_days, day].sort() }))}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${on
                        ? 'bg-swift-strong border-swift-strong text-white' : 'border-gray-700 text-gray-400 hover:border-gray-500'}`}>
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-500 mt-1.5">
                {w('showDaysHelp', { days: daysLabel(form.show_days) })}
              </p>
            </div>

            {/* A625: per-branch menu — which branches this item is on. Shown only when the business has more than one branch. */}
            {branches.length > 1 && (
              <div data-testid="available-at">
                <label className="block text-sm text-gray-400 mb-1.5">{w('availableAt')}</label>
                <div className="flex flex-wrap gap-1.5">
                  {branches.map((b) => {
                    const on = !hiddenDraft.has(b.id);
                    return (
                      <button key={b.id} type="button"
                        onClick={() => setHiddenDraft(prev => { const next = new Set(prev); on ? next.add(b.id) : next.delete(b.id); return next; })}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${on
                          ? 'bg-swift-strong border-swift-strong text-white' : 'border-gray-700 text-gray-500 hover:border-gray-500 line-through'}`}>
                        {b.name}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-gray-500 mt-1.5">
                  {hiddenDraft.size === 0 ? (isFood ? w('onEveryMenu') : w('onSaleEvery')) : w('offBranches', { count: hiddenDraft.size })}
                </p>
              </div>
            )}

            {/* A577: sold by weight — every business type (a shop's loose goods, a butchery, a restaurant's meat by the kilo,
                a petrol station's shop). The price above is then per kg; the scale code is what its scale prints on a label. */}
            {!form.is_fuel && (
              <div className="border border-gray-800 rounded-lg p-3 space-y-3" data-testid="sold-by-weight">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={w('soldByWeightAria')}
                    onClick={() => setForm(f => ({ ...f, sold_by: f.sold_by === 'weight' ? 'each' : 'weight' }))}
                    className={`w-10 h-5 rounded-full transition-colors relative ${form.sold_by === 'weight' ? 'bg-swift-strong' : 'bg-gray-700'}`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${form.sold_by === 'weight' ? 'start-5' : 'start-0.5'}`} />
                  </button>
                  <label className="text-sm text-gray-300">{w('soldByWeight')}</label>
                </div>
                {form.sold_by === 'weight' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm text-gray-400 mb-1.5">{w('showWeightIn')}</label>
                      <select
                        value={form.unit_label}
                        onChange={e => setForm(f => ({ ...f, unit_label: e.target.value }))}
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-swift transition-colors"
                      >
                        <option value="kg">{w('kilograms')}</option>
                        <option value="g">{w('grams')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1.5">{w('scaleCode')}</label>
                      <input
                        value={form.plu_code}
                        onChange={e => setForm(f => ({ ...f, plu_code: e.target.value.replace(/\D/g, '').slice(0, 7) }))}
                        placeholder={w('egCode', { code: '1234' })}
                        inputMode="numeric"
                        className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-swift transition-colors"
                      />
                    </div>
                    <p className="col-span-2 text-gray-600 text-xs">
                      {w('weightHelp')}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Fuel product — petrol stations only. Marks the product as a fuel
                grade sold by volume; its price above is the price per litre, and
                the desktop pump grid reads it for fuel sales. */}
            {isPetrol && (
              <div className="border border-gray-800 rounded-lg p-3 space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, is_fuel: !f.is_fuel, sold_by: !f.is_fuel ? 'volume' : 'each' }))}
                    className={`w-10 h-5 rounded-full transition-colors relative ${form.is_fuel ? 'bg-swift-strong' : 'bg-gray-700'}`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${form.is_fuel ? 'start-5' : 'start-0.5'}`} />
                  </button>
                  <label className="text-sm text-gray-300">{w('fuelGrade')}</label>
                </div>
                {form.is_fuel && (
                  <div>
                    <label className="block text-sm text-gray-400 mb-1.5">{w('soldPer')}</label>
                    <select
                      value={form.fuel_unit}
                      onChange={e => setForm(f => ({ ...f, fuel_unit: e.target.value }))}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-swift transition-colors"
                    >
                      <option value="L">{w('litre')}</option>
                      <option value="kg">{w('kilogram')}</option>
                    </select>
                    <p className="text-gray-600 text-xs mt-1.5">
                      {w('fuelHelp', { unit: form.fuel_unit || 'L' })}
                    </p>
                  </div>
                )}
              </div>
            )}

            {error && <p className="text-red-400 text-sm">{error}</p>}

            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowModal(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-2.5 text-sm transition-colors">
                {c('cancel')}
              </button>
              <button onClick={handleSave} disabled={saving} className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 font-semibold rounded-lg py-2.5 text-sm transition-colors">
                {uploading ? w('uploading') : saving ? c('saving') : c('save')}
              </button>
            </div>
        </Sheet>
      )}
      {flash && (
        <div className="fixed bottom-6 start-4 sm:start-auto end-6 z-50 bg-gray-800 border border-gray-700 text-sm text-white px-4 py-2 rounded-lg shadow-lg">
          {flash}
        </div>
      )}
      {showGenerate && (
        <GenerateBarcodes
          ids={selectedIds.size ? Array.from(selectedIds) : null}
          onClose={() => setShowGenerate(false)}
          onDone={async (n) => { setShowGenerate(false); await fetchAll(); setFlash(w('barcodesGenerated', { count: n })); }}
        />
      )}
      {showBulkPrice && (
        <BulkPriceEditor
          categories={categories}
          productIds={bulkPriceIds ?? undefined}
          onApplied={() => { fetchAll(); clearSelection(); }}
          onClose={() => setShowBulkPrice(false)}
          onToast={(m) => setBulkResult(m)}
        />
      )}
      {showBulkCost && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-900 border border-gray-800 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-gray-800">
              <h2 className="text-white font-semibold text-lg">{w('setCostPrices')}</h2>
              <p className="text-gray-400 text-sm mt-0.5">
                {w('setCostsHelp', { matrix: matrixName })}
              </p>
            </div>

            <div className="overflow-y-auto flex-1 divide-y divide-gray-800">
              {products.map(p => {
                const price = Number(p.base_price) || 0;
                const costStr = bulkCosts[p.id] ?? '';
                const cost = parseFloat(costStr);
                const margin = price > 0 && costStr !== '' && Number.isFinite(cost)
                  ? ((price - cost) / price) * 100 : null;
                return (
                  <div key={p.id} className="flex items-center gap-3 px-5 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">{p.name}</p>
                      <p className="text-xs text-gray-500" dir="ltr">{money(price, currency)}</p>
                    </div>
                    {margin != null && (
                      <span dir="ltr" className={`text-xs tabular-nums w-14 text-end ${margin >= 60 ? 'text-green-400' : margin >= 30 ? 'text-amber-400' : 'text-red-400'}`}>
                        {pct(margin, 0)}
                      </span>
                    )}
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-gray-500">{currency}</span>
                      <input
                        type="number"
                        min="0"
                        value={costStr}
                        onChange={e => setBulkCosts(m => ({ ...m, [p.id]: e.target.value }))}
                        placeholder="0"
                        className="w-24 bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-swift"
                      />
                    </div>
                  </div>
                );
              })}
              {products.length === 0 && (
                <p className="text-gray-500 text-sm text-center py-10">{w('noProductsYet')}</p>
              )}
            </div>

            {bulkResult && <p className="text-amber-400 text-sm px-5 pt-3">{bulkResult}</p>}

            <div className="flex gap-3 px-5 py-4 border-t border-gray-800">
              <button onClick={() => setShowBulkCost(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg py-2.5 text-sm transition-colors">
                {c('cancel')}
              </button>
              <button onClick={saveBulkCost} disabled={bulkSaving} className="flex-1 bg-swift hover:bg-swift-light disabled:opacity-40 text-gray-950 font-semibold rounded-lg py-2.5 text-sm transition-colors">
                {bulkSaving ? c('saving') : w('saveCosts')}
              </button>
            </div>
          </div>
        </div>
      )}
      {showMenuUpload && (
        <Suspense fallback={null}>
          <MenuUpload
            onDone={() => fetchAll()}
            onClose={() => setShowMenuUpload(false)}
            onToast={(m) => setFlash(m)}
          />
        </Suspense>
      )}
      {showBulkImages && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4" onClick={() => setShowBulkImages(false)}>
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-end mb-2">
              <button onClick={() => setShowBulkImages(false)} className="text-gray-400 hover:text-white text-sm px-2 py-1">✕ {c('close')}</button>
            </div>
            <BulkImageUpload products={products} onDone={() => fetchAll()} />
          </div>
        </div>
      )}
      <ConfirmModal state={confirmState} onClose={closeConfirm} />
    </div>
  );
}
