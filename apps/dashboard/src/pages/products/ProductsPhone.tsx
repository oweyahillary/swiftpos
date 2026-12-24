/**
 * ProductsPhone — the owner / manager phone Menu (products). DashboardLayout's MobileShell renders this inside its
 * <Outlet/> when the route is /dashboard/products on the Android app; ProductsPage swaps to it on isNativeApp() while
 * keeping its own edit modal and the Variants / Recipe drawers mounted, so every action still runs the one implementation.
 *
 * It fixes the owner's #2: the desktop crammed five action buttons (Variants · Recipe · Disable · Edit · Delete) into a
 * sticky cell that overflowed the row on a narrow screen. Here a tap on a row opens a bottom action SHEET instead — the
 * row shows only the essentials (image, name, a couple of badges, price), and the actions live in the sheet.
 */
import { useState, type Dispatch, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import type { Product, Category } from '../../types';
import { money } from '../../lib/format';
import { useBackDismiss } from '../../hooks/useBackDismiss';
import { useWords } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { CATALOGUE_PRODUCTS_WORDS } from '@zaptill/core/words/office/catalogue/products';

export interface ProductsPhoneProps {
  products: Product[];               // already filtered by ProductsPage (search + category)
  categories: Category[];
  currency: string;
  search: string;        setSearch: Dispatch<SetStateAction<string>>;
  filterCategory: string; setFilterCategory: Dispatch<SetStateAction<string>>;
  productRecipes: Set<string>;
  isFood: boolean; isPetrol: boolean;
  termProducts: string;              // the business-type word for "products" (e.g. "Menu items"), in the person's language
  termProduct: string;               // … and for one
  onAdd: () => void;
  onEdit: (p: Product) => void;
  onDelete: (id: string) => void;
  onVariants: (p: Product) => void;
  onRecipe: (p: Product) => void;
  onToggleStatus: (p: Product) => void;
}

function Thumb({ p }: { p: Product }) {
  if (p.image_url) return <img src={p.image_url} alt="" className="w-11 h-11 rounded-xl object-cover flex-shrink-0" />;
  return (
    <span className="w-11 h-11 rounded-xl bg-gray-800 text-gray-500 flex-shrink-0 grid place-items-center text-sm font-bold">
      {(p.name ?? '').trim().charAt(0).toUpperCase() || '·'}
    </span>
  );
}

export default function ProductsPhone(props: ProductsPhoneProps) {
  const { products, categories, currency, search, setSearch, filterCategory, setFilterCategory,
    productRecipes, isFood, isPetrol, termProducts, termProduct, onAdd, onEdit, onDelete, onVariants, onRecipe, onToggleStatus } = props;
  const w = useWords(CATALOGUE_PRODUCTS_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const [sheet, setSheet] = useState<Product | null>(null);

  // Hardware back closes the action sheet first (LIFO stack) — no page jump.
  useBackDismiss(() => setSheet(null), !!sheet);

  const act = (fn: (p: Product) => void) => { const p = sheet; setSheet(null); if (p) fn(p); };

  return (
    <div className="px-4 pt-3 pb-24">

      {/* Search */}
      <div className="flex items-center gap-2.5 rounded-xl bg-gray-900 border border-gray-800 px-3.5 py-2.5">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-500 flex-shrink-0"><circle cx="11" cy="11" r="7" /><path d="m20 20-3-3" /></svg>
        <input value={search} onChange={e => setSearch(e.target.value)} inputMode="search"
          placeholder={w('searchWhat', { what: termProducts.toLowerCase() })}
          className="flex-1 min-w-0 bg-transparent text-white placeholder-gray-500 text-[15px] focus:outline-none" />
        {search && (
          <button onClick={() => setSearch('')} aria-label={c('clear')} className="text-gray-500 flex-shrink-0 active:text-white">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        )}
      </div>

      {/* Category segments */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 mt-3 pb-0.5">
        {[{ id: '', name: w('all') }, ...categories].map(cat => {
          const on = filterCategory === cat.id;
          return (
            <button key={cat.id || 'all'} onClick={() => setFilterCategory(cat.id)}
              className={`flex-shrink-0 px-3.5 py-2 rounded-full text-[13.5px] font-semibold border transition-colors ${
                on ? 'bg-white text-gray-950 border-white' : 'bg-gray-900 text-gray-400 border-gray-800'}`}>
              {cat.name}
            </button>
          );
        })}
      </div>

      <p className="mt-3 mb-2 px-0.5 text-[13px] font-semibold text-gray-500">
        {w('countWhat', { count: products.length, what: (products.length === 1 ? termProduct : termProducts).toLowerCase() })}
      </p>

      {/* Rows */}
      {products.length === 0 ? (
        <p className="px-1 py-10 text-center text-sm text-gray-500">
          {search || filterCategory ? w('nothingMatches') : w('noneYetTap', { what: termProducts.toLowerCase() })}
        </p>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800">
          {products.map(p => {
            const off = p.status !== 'active';
            return (
              <button key={p.id} onClick={() => setSheet(p)}
                className="w-full flex items-center gap-3 px-3.5 py-3 text-start border-b border-gray-800 last:border-b-0 active:bg-gray-800/60">
                <Thumb p={p} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className={`font-semibold truncate ${off ? 'text-gray-500' : 'text-white'}`}>{p.name}</span>
                    {p.has_variants && <span className="flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-swift/15 text-swift-text">{w('variants')}</span>}
                    {off && <span className="flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-700 text-gray-400">{w('off')}</span>}
                  </span>
                  <span className="block text-[13px] text-gray-500 truncate">
                    {p.description || p.categories?.name || w('uncategorised')}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 flex-shrink-0">
                  <span dir="ltr" className={`font-bold tabular-nums ${off ? 'text-gray-500' : 'text-white'}`}>{money(p.base_price, currency)}</span>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-gray-600"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Add (floats above the bottom tabs) */}
      <button onClick={onAdd} aria-label={w('addWhat', { what: termProducts.toLowerCase() })}
        className="fixed end-4 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 h-14 w-14 rounded-2xl bg-swift-strong text-white grid place-items-center shadow-lg shadow-swift-strong/30 active:scale-95 transition-transform">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
      </button>

      {/* Action sheet */}
      {sheet && createPortal(
        <>
          <div className="fixed inset-0 z-40 bg-black/60 animate-fade-in" onClick={() => setSheet(null)} />
          <div role="dialog" aria-label={sheet.name} className="fixed inset-x-0 bottom-0 z-50 bg-gray-900 border-t border-gray-800 rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+12px)]">
            <div className="pt-2.5 pb-1"><div className="mx-auto w-9 h-1 rounded-full bg-gray-700" /></div>
            <div className="px-5 pt-1 pb-2">
              <p className="text-white font-bold text-[17px] truncate">{sheet.name}</p>
              <p className="text-gray-500 text-[13px]">{sheet.categories?.name ?? w('uncategorised')} · {sheet.status === 'active' ? (isFood ? w('onMenu') : w('onSale')) : (isFood ? w('offMenu') : w('offSale'))} · <span dir="ltr">{money(sheet.base_price, currency)}</span></p>
            </div>
            <div className="px-2 pb-1">
              <SheetItem onClick={() => act(onEdit)} label={w('editProduct')}
                icon={<path d="M4 20h16M6 16l10-10 2 2L8 18z" />} />
              {!isPetrol && (
                <SheetItem onClick={() => act(onVariants)} label={w('variantsAddons')}
                  icon={<path d="M4 7h16M4 12h16M4 17h10" />} />
              )}
              {isFood && (
                <SheetItem onClick={() => act(onRecipe)} label={productRecipes.has(sheet.id) ? w('recipeCost') : w('addRecipeCost')}
                  icon={<path d="M6 3h12v18l-6-4-6 4z" />} />
              )}
              <SheetItem onClick={() => act(onToggleStatus)} label={sheet.status === 'active' ? (isFood ? w('takeOffMenu') : w('takeOffSale')) : (isFood ? w('putOnMenu') : w('putOnSale'))}
                icon={<><circle cx="12" cy="12" r="8" /><path d={sheet.status === 'active' ? 'M8 12h8' : 'M12 8v8M8 12h8'} /></>} />
              <SheetItem onClick={() => act(p => onDelete(p.id))} label={c('delete')} danger
                icon={<path d="M5 7h14M9 7V5h6v2M7 7l1 13h8l1-13" />} />
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  );
}

function SheetItem({ onClick, label, icon, danger }: { onClick: () => void; label: string; icon: React.ReactNode; danger?: boolean }) {
  return (
    <button onClick={onClick}
      className={`w-full flex items-center gap-3.5 px-3 py-3.5 rounded-xl text-[16px] font-semibold active:bg-gray-800 ${danger ? 'text-red-400' : 'text-gray-100'}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"
        className={`flex-shrink-0 ${danger ? 'text-red-400' : 'text-gray-400'}`}>{icon}</svg>
      {label}
    </button>
  );
}
