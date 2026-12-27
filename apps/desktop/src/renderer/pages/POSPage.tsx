import { useEffect, useState, useRef, useCallback, useMemo, memo, lazy, Suspense, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { applyOffers, type Offer } from '@zaptill/core/offers';   // A445
type PlatformLib = typeof import('@zaptill/core/platformPrices');   // A619: loaded when the payment screen opens
import { posApi } from '../lib/posApi';
import { cartSubtotal, extractTaxes, computeUnitPrice, computeLineTotal, generateOrderNumber, effectivePrice } from '../lib/cart';
import type { CartItem } from '../lib/cart';
import { modeFlags } from '../lib/posMode';
import type { ModeFlags } from '../lib/posMode';
import { listHeldOrders, holdOrder, recallHeldOrder, deleteHeldOrder, importLegacyHeldOrders } from '../lib/heldOrders';
import type { HeldOrder } from '../lib/heldOrders';
// Multilingual (2026-12-20): the table map loads when a restaurant shows it (a shop never does), like PumpsView — off the
// start-up chunk, which the word lists grew (lazy-load-a517's 460 kB).
const TablesView = lazy(() => import('../components/TablesView'));
// A588: the forecourt (pumps, gauges, the fuel keypad) loads when a petrol station opens it — not in every POS's start.
const PumpsView = lazy(() => import('../components/PumpsView'));
// Owner, 2026-11-04 (online licence): move the open order to another table — loaded when opened.
const TransferTableModal = lazy(() => import('../components/TransferTableModal'));
import type { DiningTable, Pump } from '../lib/posApi';
import { buildTicketLines, kitchenOnly, linesForStation, routingIsConfigured, ROUTING_UNCONFIGURED } from '../lib/ticketLines';
import type { StationRouting } from '../lib/ticketLines';
import type { ComboMap } from '../lib/ticketLines';
import { usePrinterSettings } from '../hooks/usePrinterSettings';
import VariantModal from '../components/VariantModal';
import MethodDot from '@zaptill/ui/MethodDot';
import LineChips, { type LineChipsLook } from '@zaptill/ui/LineChips';
import TileBadges, { type TileBadgesLook } from '@zaptill/ui/TileBadges';
import PaymentModal from '../components/PaymentModal';
import type { PaymentResult, PlatformCart } from '../components/PaymentModal';
const PrinterSettingsModal = lazy(() => import('../components/PrinterSettingsModal'));   // multilingual: opened from the menu, never needed for a sale — off the start-up chunk
import OpenDrawerModal from '../components/OpenDrawerModal';
import HeldOrdersModal from '../components/HeldOrdersModal';
// A595: a void / refund is opened rarely — kept out of the main chunk (lazy-load-a517: < 460 kB since 2026-11-04) to make room for the split
// rights' catalogue the POS reads (shared/permissions.ts).
const VoidModal = lazy(() => import('../components/VoidModal'));
// A444: one order from History. A621: loaded when opened — keeps the POS's main chunk under its budget (450 kB then, 460 kB since 2026-11-04) with the
// M-Pesa payment notifications added to the payment screen and the POS page.
const OrderDetailPanel = lazy(() => import('../components/OrderDetailPanel'));
import { reverseActionFor, isRefunded, ageMinutes, VOID_WINDOW_MIN, type ReverseRights } from '../lib/voidRefund';
import { can } from '../lib/access';   // A490: the one rule
import { filterSummary, emptyGridMessage } from '../lib/posFilter';
import { syncNotice, type SyncStatusLike } from '../lib/syncNotice';
import ShiftPanel from './ShiftPanel';
const NoteModal = lazy(() => import('../components/NoteModal'));   // multilingual: opened when a note is added — off the start-up chunk
import { noteLines } from '@zaptill/core/orderNotes';
import { historyView, historyChoices, orderMethod, historyTotal, historyByCashier, orderCashierName, type HistorySort } from '@zaptill/core/historyView';
import { deliveryProblem, cleanDeliveryFee, customerDeliveryFee, autoFreeDelivery } from '@zaptill/core/delivery';
import { noPosFeatures, type PosFeatures } from '@zaptill/core/posFeatures';
import { NO_FREEZE, isFrozen, frozenMessage, type StockCountFreeze } from '@zaptill/core/stockCountFreeze';   // A394
import { NO_STOCK_VIEW, showsSoldOut, hiddenOutOfStock, stockRefusals, type OutOfStockMode, type StockView } from '@zaptill/core/stockGate';   // A563
import type { ZReport } from '../lib/posApi';
import type { KitchenLinePayload, OpenKitchenOrder, LoyaltyBefore } from '../lib/posApi';
import { pointsAfterSale } from '@zaptill/core/tender';   // owner 2026-11-04: loyalty on the desktop (online licence)
import { COURSES, withCourse, toggledHold, isHeld, heldCourses, firedCourse } from '@zaptill/core/courses';   // owner 2026-11-04
// A607: the kitchen-void dialog loads when it opens (room in the main chunk for the customer's details — lazy-load-a517).
const KitchenVoidModal = lazy(() => import('../components/KitchenVoidModal'));
import { sentQtyOf, unsentQtyOf, anySent, voidQtyFor, maySendBeforePay } from '@zaptill/core/kitchenLines';
import { onGrid } from '@zaptill/core/productDays';
import { exactFirst } from '@zaptill/core/paginate';   // A472
import { useGridWindow } from '../hooks/useGridWindow';   // A472
import { reportBusy } from '../lib/activity';   // A508
import CategoryPanel, { useCategoryPanel, useNarrowWindow, PanelToggle, CategoryChip, MenuBar, LaterButton, CategoryBar } from '../components/CategoryPanel';   // A537; A566; A580; 8n
import { DEFAULT_CATEGORY_LAYOUT, type CategoryLayout } from '@zaptill/core/categoryLayout';   // 8n
import { LanguageToggle, useItemName, useWords } from '@zaptill/ui/i18n';   // multilingual
import { useMethodWords } from '@zaptill/ui/methodWords';   // multilingual: built-in payment methods' names
import { SALE_WORDS } from '@zaptill/core/words/sale';   // multilingual (phase 2b): this screen's words
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { CATEGORY_WORDS } from '@zaptill/core/words/categories';   // multilingual round 2: "Other" for the categories in no menu
import { PAY_WORDS } from '@zaptill/core/words/payment';
import { ALL_MENUS, categoriesForMenu, gridMenuScope, inMenuScope, menuBarTabs, menuScope, menuTabs, resolveCategory, menuBarLabel } from '@zaptill/core/menuFilter';   // A537; A566
// A566: A564's lookup, from the selling screen. A588: loaded when opened (rarely used; A517's budget).
const FindInBranches = lazy(() => import('../components/BranchStockTab').then((m) => ({ default: m.FindInBranches })));
import { mayCheckOtherBranches, outHereMatches, outHereNote } from '../lib/branchCheck';   // A566
import { useOnlineLicence } from '../lib/onlineLicence';   // A566 (A460)
// A606: the customer screen's feed — its own chunk, loaded on the first sale change (the POS's main chunk stays small).
const loadDisplayFeed = () => import('../lib/customerDisplayFeed');
import type { PayDraft } from '../lib/customerDisplayFeed';
import { businessTerms } from '@zaptill/core/businessTerms';   // A573: Menus / Departments / Groups
import { hiddenByHours, hoursRefusal, itemAsleep, laterPeek, type MenuHoursView, type PosHoursWords } from '@zaptill/core/menuHours';   // A578: menus by time of day; A580: Later
import { useMenuHours } from '../lib/useMenuHours';   // A578
// A577: items sold by weight — the keypad loads on its first use (the main chunk's budget, lazy-load-a517).
const WeightModal = lazy(() => import('../components/WeightModal'));
// A595 (owner decision D1): add a customer with their KRA PIN — loaded when opened (the main chunk budget).
const SaleCustomer = lazy(() => import('../components/SaleCustomer'));   // A607: the customer for this sale (A595's + Customer inside)
const MpesaArrivedNotice = lazy(() => import('../components/MpesaArrivedNotice'));   // A621: "KES 1,080 received — JOHN — …"
import { parseScaleBarcode, findScaleProduct, scaleLine, isSoldByWeight, weightUnitOf, formatWeight, type ScaleSettings, type WeighedLine } from '@zaptill/core/scaleBarcode';   // A577
import { sayText } from '@zaptill/ui/serverWords';   // phase 5 part C: a refusal from main, said

interface Props {
  business: { id: string; name: string; currency: string };
  onLogout: () => void;
  /** A421: a shift closed on this till signs the person out to the PIN screen, with a line for it there. */
  onShiftClosed?: (notice?: string) => void;
  // Present only when the signed-in staff member has manager rights. The POS
  // screen was previously a one-way trip: an owner who opened it to check a
  // change had to sign out and re-enter a PIN to get back to the Menu tab,
  // which on a setup day is that loop every few minutes.
  onOpenManager?: (tab?: 'dayclose') => void;   // A405: 'dayclose' opens Manager on Close Day
  /** 0.6.35 (A384): open "What to do when". */
  onHelp?: () => void;
  /**
   * May this person change printer configuration? Same test as onOpenManager,
   * but passed explicitly rather than inferred from it — inferring a permission
   * from the presence of a navigation callback is the kind of coupling that
   * quietly grants access the day someone adds a second reason to show the
   * button.
   */
  canManagePrinters?: boolean;
  /** A355 → A490: may this person void (sales.void) / refund (sales.refund)? Cashiers get no History reversal buttons. */
  reverseRights?: ReverseRights;
  /** A490: may this person close the day (shifts.close_day)? The day-lock banner's "Close day now" is theirs. */
  canCloseDay?: boolean;
  /** A490: may this person give a discount by hand (sales.discount)? The main process refuses the sale otherwise. */
  canDiscount?: boolean;
  /** A341: may this person add an expense type from the Shift panel (expenses.manage)? */
  canAddExpenseType?: boolean;
  /** A363 → A490: may this person see the till's sync status (back office — lib/access backOffice)? A cashier sees none. */
  canSeeSync?: boolean;
  /** A519: may this person START a sale (lib/access maySell — orders.create)? Lost mid-shift: the open bill can still be
   *  held, sent and paid; a new one is refused (main checks the same — main/sellGate.ts). */
  canSell?: boolean;
}


// 0.6.28: every cart line carries an id — the kitchen ledger and kitchen voids key on it. A held tab saved before 0.6.28
// has none (and only kotSent): each line gets one, and "sent" becomes a count (sentQty).
const newLineId = () => (globalThis.crypto?.randomUUID?.() ?? `l-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
const withLineIds = (cart: CartItem[]): CartItem[] =>
  (cart ?? []).map((i) => ({ ...i, lineId: i.lineId ?? newLineId(), sentQty: sentQtyOf(i) }));

// A470: one product on the grid. Memoised — with a stable onTap (POSPage's tapTile) it re-renders only when its own
// product or its count on the order changes, so a tap on a 1,000-item grid redraws one tile, not all of them.
// The press answers at once (active:scale + a deeper border); the hover lift only where there is a real pointer, so a
// touch screen's sticky :hover does not leave the last tile enlarged. The count badge bumps on each change (keyed on the
// count, the animation replays). Pictures load as they scroll into view and decode off the main thread.
// A566: a long press (touch) or a right-click (mouse) on a tile → "Check other branches" — only when the selling screen
// may offer it (inventory.view + the online licence); the click that ends a long press does not also add the item.
const LONG_PRESS_MS = 550;
function useLongPress(on: (() => void) | null) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fired = useRef(false);
  const last = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  useEffect(() => cancel, []);
  if (!on) return { consume: () => false, handlers: {} };
  const trigger = () => {   // a touch long press can also raise contextmenu: open once
    if (Date.now() - last.current < 800) return;
    last.current = Date.now(); fired.current = true; on();
  };
  return {
    /** True once after a long press opened the offer — the click that follows is not a tap. */
    consume: () => { const f = fired.current; fired.current = false; return f; },
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        fired.current = false; cancel();
        if (e.button !== 0) return;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = setTimeout(() => { timer.current = null; trigger(); }, LONG_PRESS_MS);
      },
      onPointerMove: (e: ReactPointerEvent) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
      },
      onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
      onContextMenu: (e: ReactMouseEvent) => { e.preventDefault(); cancel(); trigger(); fired.current = false; },
    },
  };
}

// A563: `soldOut` — the owner chose "Show as sold out" and this branch's stock of it is 0 or less: greyed, a "Sold out"
// badge, and a tap says so instead of adding it (main refuses it at Charge too).
// A580: `later` — the item's menu is closed and shown only because "Later" is on: greyed with a "Later" badge; a tap is
// refused in A578's words (handleTap's first check), nothing added.
/** How this POS paints a cart line's chips (the class names stay in this app, where its Tailwind build finds them). */
const LINE_CHIPS_LOOK: LineChipsLook = {
  row: 'flex flex-wrap gap-1',
  variant: 'text-xs bg-gray-800 text-gray-400 px-1.5 py-0.5 rounded',
  addOn: 'text-xs bg-gray-800 text-purple-400 px-1.5 py-0.5 rounded',
};

/** How this POS paints a tile's badges: Later / Sold out top right, Options top left. */
const TILE_BADGES_LOOK: TileBadgesLook = {
  later: 'absolute top-2 right-2 z-10 bg-gray-950/90 border border-dashed border-gray-500 text-gray-200 text-[11px] font-semibold px-1.5 py-0.5 rounded',
  soldOut: 'absolute top-2 right-2 z-10 bg-gray-950/90 border border-gray-600 text-gray-100 text-[11px] font-semibold px-1.5 py-0.5 rounded',
  options: 'absolute top-2 left-2 text-[11px] bg-gray-800/80 text-gray-300 px-1.5 py-0.5 rounded',
};

/** A588: a petrol station's two counters, always at the top — the pumps (fuel) and the forecourt shop (its items). */
function ForecourtTabs({ view, onView }: { view: string; onView: (v: 'pumps' | 'products') => void }) {
  const w = useWords(SALE_WORDS);
  const tab = (v: 'pumps' | 'products', label: string, icon: string) => (
    <button type="button" role="tab" aria-selected={view === v} data-testid={`forecourt-tab-${v === 'pumps' ? 'pumps' : 'shop'}`}
      onClick={() => onView(v)}
      className={`press flex-1 min-h-[44px] rounded-lg text-sm font-semibold transition-colors ${view === v
        ? 'bg-action-500 text-gray-950' : 'text-gray-300 hover:text-white hover:bg-gray-800'}`}>
      <span aria-hidden className="me-1.5">{icon}</span>{label}
    </button>
  );
  return (
    <div role="tablist" aria-label={w('forecourt')} data-testid="forecourt-tabs" className="flex gap-1 p-1 mx-4 mt-3 rounded-xl bg-gray-900 border border-gray-800">
      {tab('pumps', w('pumps'), '⛽')}
      {tab('products', w('shop'), '🛒')}
    </div>
  );
}

const ProductTile = memo(function ProductTile({ product, cartCount, currency, onTap, setInfoProduct, soldOut = false, later = false, onCheckBranches }: {
  product: any; cartCount: number; currency: string; onTap: (product: any) => void; setInfoProduct: (product: any) => void; soldOut?: boolean; later?: boolean;
  /** A566: long press / right-click → "Check other branches" (absent = not offered). */
  onCheckBranches?: (product: any) => void;
}) {
  const w = useWords(SALE_WORDS);
  const nameOf = useItemName();   // multilingual phase 3
  const inCart = cartCount > 0;
  const press = useLongPress(onCheckBranches ? () => onCheckBranches(product) : null);
  return (
    <button
      onClick={() => { if (press.consume()) return; onTap(product); }}
      {...press.handlers}
      aria-disabled={soldOut || later || undefined}
      data-testid={later ? 'tile-later' : soldOut ? 'tile-sold-out' : undefined}
      className={`relative bg-gray-900 border rounded-xl p-3 text-start transition duration-150 ease-out [@media(hover:hover)]:hover:scale-[1.02] active:scale-[0.97] active:duration-75 active:border-action-500 ${soldOut || later ? 'opacity-50 grayscale border-gray-800' : inCart ? 'border-action-500/60 bg-action-500/5' : 'border-gray-800 hover:border-gray-700'}`}
    >
      {/* "Later", "Sold out", "Options" — sentence case, the same words on the web POS (@zaptill/ui TileBadges, 2026-11-04) */}
      <TileBadges later={later} soldOut={soldOut} options={!!(product.has_variants || product.has_modifiers)} look={TILE_BADGES_LOOK} />
      {inCart && !soldOut && (
        <span key={cartCount} data-testid="tile-count"
          className="absolute top-2 end-2 bg-action-500 text-gray-950 text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center animate-bump">
          {cartCount}
        </span>
      )}
      {product.image_url ? (
        <img src={product.image_url} alt={nameOf(product)} loading="lazy" decoding="async" className="w-full h-20 object-cover rounded-lg mb-2" />
      ) : (
        <div className="w-full h-20 bg-gray-800 rounded-lg mb-2 flex items-center justify-center text-2xl">
          {product.categories ? '🍽️' : '📦'}
        </div>
      )}
      <p className="text-white text-sm font-medium leading-tight truncate">{nameOf(product)}</p>
      <p className="text-green-400 text-sm font-semibold mt-1">
        {product.has_variants ? w('from') : ''}{currency} {Number(effectivePrice(product)).toLocaleString()}
      </p>
      {String(product.description ?? '').trim() && (
        <span role="button" tabIndex={0} aria-label={w('about', { name: nameOf(product) })} data-testid="product-info"
          onClick={(e) => { e.stopPropagation(); setInfoProduct(product); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setInfoProduct(product); } }}
          className="absolute bottom-2 end-2 w-7 h-7 rounded-full bg-gray-800 border border-gray-700 text-gray-200 text-sm flex items-center justify-center hover:border-gray-500">
          ⓘ
        </span>
      )}
    </button>
  );
});

export default function POSPage({ business, onLogout, onShiftClosed, onOpenManager, canManagePrinters = false, reverseRights = { void: false, refund: false }, canCloseDay = false, canDiscount = false, canAddExpenseType = false, canSeeSync = false, canSell = true, onHelp }: Props) {
  const w = useWords(SALE_WORDS);   // multilingual (phase 2b)
  const tw = useWords(TERMS_WORDS);
  const payW = useWords(PAY_WORDS);
  const mw = useMethodWords();
  const nameOf = useItemName();   // multilingual phase 3: menu names in the second language
  const categoryWords = useWords(CATEGORY_WORDS);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [menus, setMenus] = useState<any[]>([]);   // A537: Food, Soft drinks … ([] = none: the plain category list)
  const [branchId, setBranchId] = useState<string | null>(null);
  // Real business rate from /api/pos/init, persisted locally by each catalogue
  // pull. Null only before the first sync completes.
  const [vatRateFromServer, setVatRateFromServer] = useState<number | null>(null);
  const [ctlRateFromServer, setCtlRateFromServer] = useState<number>(0);
  // Discount ceiling the server will enforce on write. Null until the first
  // sync, when the shared default (the server's own) applies instead.
  const [maxDiscountPct, setMaxDiscountPct] = useState<number | null>(null);
  // Combo definitions and kitchen routing, refreshed by each catalogue pull.
  const [comboItems, setComboItems] = useState<ComboMap>({});
  const [kitchenCategoryIds, setKitchenCategoryIds] = useState<string[]>([]);
  const [branchName, setBranchName] = useState<string | null>(null);
  // Station routing, pulled with the catalogue. Empty stations means unconfigured,
  // and every path below falls back to the old kitchen/dispatcher behaviour.
  const [routing, setRouting] = useState<StationRouting>(ROUTING_UNCONFIGURED);
  // Printed on the dispatcher ticket so a packing station serving three tills
  // can tell which one sent the order.
  const [deviceName, setDeviceName] = useState<string | null>(null);
  // Cashier on the receipt — attribution matters when three tills share a branch.
  const [cashierName, setCashierName] = useState<string | null>(null);
  // A59: the signed-in staff may force-close a drawer if they hold the dedicated
  // shifts.force_close key or the broad settings.manage — same rule the server
  // route now enforces (requireAnyPermission). Owner carries '*'.
  const [canForceClose, setCanForceClose] = useState(false);
  // One bill number held in reserve so ensureOrderNumber() can stay synchronous —
  // it is called from non-async paths like autoHold, which several table
  // handlers invoke and then immediately depend on having cleared the cart.
  //
  // Drawn LAZILY: when the cart goes from empty to non-empty, not when this
  // screen mounts. Reserving at mount meant every visit to the POS screen
  // consumed a number whether or not anything was sold, so the bill sequence
  // acquired gaps just from navigating — and the Manager button added today
  // makes that round trip far easier to make. A bill sequence with unexplained
  // holes is an awkward thing to hand a tax inspector.
  //
  // A number can still be burned by closing the app mid-order. That is a real
  // sale that was abandoned, which is the kind of gap a sequence is allowed to
  // have.
  const [reservedBill, setReservedBill] = useState<string | null>(null);
  // How many times this order was sent to the kitchen. Printed on the receipt
  // the way the incumbent does it, so a manager reconciling a bill against the
  // kitchen's tickets can see whether it was fired once or amended twice.
  const [kotCount, setKotCount] = useState(0);
  const [receiptHeader, setReceiptHeader] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [variantProduct, setVariantProduct] = useState<any | null>(null);

  // Business mode — from device config (written at install). Defaults to the
  // retail grid until the config loads; restaurant/café unlock tabs + KOT.
  const [flags, setFlags] = useState<ModeFlags>(modeFlags('retail'));
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'retail' | 'delivery'>('retail');
  // Rider name, only meaningful on a delivery. Cleared whenever the type changes
  // so a name can never leak onto a counter sale.
  const [deliveryPerson, setDeliveryPerson] = useState('');
  // A367: the note on the whole order, and which note the editor has open (a line index, or 'order').
  const [orderNote, setOrderNote] = useState('');
  const [noteFor, setNoteFor] = useState<number | 'order' | null>(null);
  // A577: the item sold by weight whose weight is being typed (the keypad), and the scale label layout (pos:init).
  const [weighFor, setWeighFor] = useState<any | null>(null);
  // Main sends it already cleaned (getScaleSettings: the default until the cloud says); null = a main before A577.
  const [scaleSettings, setScaleSettings] = useState<ScaleSettings | null>(null);
  const [notePicks, setNotePicks] = useState<string[]>([]);
  useEffect(() => { posApi.pos.notePicks().then(setNotePicks).catch(() => setNotePicks([])); }, []);
  // 8n (owner, 2026-11-05): the branch's category layout — the side panel (the standard) or the top bar. Main keeps the
  // last value the cloud said (offline too); read at start and after every pull (a manager's change on another POS).
  const [categoryLayout, setCategoryLayout] = useState<CategoryLayout>(DEFAULT_CATEGORY_LAYOUT);
  useEffect(() => {
    const load = () => posApi.pos.categoryLayout().then((r) => { if (r?.layout) setCategoryLayout(r.layout); }).catch(() => {});
    load();
    return posApi.pos.onCatalogueChanged(load);
  }, []);
  // 0.6.27: the client's POS switches (admin portal) — read at start and after every catalogue pull.
  const [posFeatures, setPosFeatures] = useState<PosFeatures>(noPosFeatures());
  useEffect(() => {
    const load = () => posApi.pos.features().then(setPosFeatures).catch(() => {});
    load();
    return posApi.pos.onCatalogueChanged(load);
  }, []);
  // A394: items a stock count freezes (the owner's choice) — refused here until counted; re-read after every pull.
  const [countFreeze, setCountFreeze] = useState<StockCountFreeze>(NO_FREEZE);
  const [frozenNote, setFrozenNote] = useState<string | null>(null);
  useEffect(() => {
    const load = () => posApi.pos.stockCountFreeze().then(setCountFreeze).catch(() => {});
    load();
    return posApi.pos.onCatalogueChanged(load);
  }, []);
  // A521 (#7): a manager's PIN releases a frozen item on this till (until the freeze list changes); no new banner — the
  // refusal says "or ask a manager" and offers the PIN box under it.
  const [frozenFor, setFrozenFor] = useState<any | null>(null);
  const [frozenPin, setFrozenPin] = useState('');
  const [frozenErr, setFrozenErr] = useState('');
  const frozenReleased = useRef<Set<string>>(new Set());   // a ref: the released tap goes through at once
  useEffect(() => { frozenReleased.current = new Set(); }, [countFreeze]);
  useEffect(() => {
    if (!frozenNote || frozenFor) return;
    const t = setTimeout(() => setFrozenNote(null), 5000);
    return () => clearTimeout(t);
  }, [frozenNote, frozenFor]);
  const refuseFrozen = (product: any): boolean => {
    if (!isFrozen(countFreeze, product?.id) || frozenReleased.current.has(product?.id)) return false;
    setFrozenNote(frozenMessage(countFreeze.ref, product?.name ? nameOf(product) : w('thisItem'), w));
    setFrozenFor(product); setFrozenPin(''); setFrozenErr('');
    return true;
  };
  // A563: the owner's "When an item's stock reaches zero" and this branch's known levels (tracked items only), read after
  // every pull, every sale and every 20 s (a stock change alone does not re-read the menu, A535). Refs too: the scanner's
  // listener and a quick double tap read the latest, not the render they were made in.
  const [stockView, setStockView] = useState<StockView & { mode: OutOfStockMode }>({ mode: 'sell', ...NO_STOCK_VIEW });
  const stockViewRef = useRef(stockView);
  stockViewRef.current = stockView;
  const loadStockView = useCallback(() => {
    // Set only when it changed: the grid's list is worked out again on a change, not every 20 s (A470).
    posApi.pos.stockView().then((v) => {
      if (v && typeof v === 'object') setStockView((cur) => (JSON.stringify(cur) === JSON.stringify(v) ? cur : v));
    }).catch(() => { /* keep: unknown sells */ });
  }, []);
  useEffect(() => {
    loadStockView();
    const t = setInterval(loadStockView, 20_000);
    const off = posApi.pos.onCatalogueChanged(loadStockView);
    return () => { clearInterval(t); off?.(); };
  }, [loadStockView]);
  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;
  /** A563: one more of `product` would take the order past what this branch is KNOWN to have — say so and refuse. */
  const refuseOutOfStock = (product: any): boolean => {
    const v = stockViewRef.current;
    if (v.mode === 'sell' || !product?.id || product?.is_fuel) return false;
    const lines = [...cartRef.current.filter((i) => !i.isFuel).map((i) => ({ product_id: i.product?.id, name: i.product?.name, quantity: i.quantity })),
      { product_id: product.id, name: product.name, quantity: 1 }];
    const mine = stockRefusals(v.mode, v, lines).find((r) => r.index === lines.length - 1);
    if (!mine) return false;
    setFrozenFor(null);
    setFrozenNote(mine.message);
    return true;
  };
  const closeFrozen = () => { setFrozenFor(null); setFrozenNote(null); setFrozenPin(''); setFrozenErr(''); };
  const releaseFrozen = async () => {
    const p = frozenFor;
    if (!p || !frozenPin.trim()) return;
    const r = await posApi.pos.approveFrozenSale(frozenPin.trim(), p.id).catch((e: any) => ({ ok: false, error: e?.message ?? w('pinCheckFailed') }));
    if (!r.ok) { setFrozenErr(sayText(r.error) || w('pinUnknown')); setFrozenPin(''); return; }
    frozenReleased.current.add(p.id);
    closeFrozen();
    // Released: the tap goes through now (the next taps too, until the count's list changes).
    setTimeout(() => handleTapRef.current(p), 0);
  };
  // 0.6.27: the delivery fee the customer pays on top (with the 'delivery_fee' switch), and why Pay is held back.
  const [deliveryFee, setDeliveryFee] = useState('');
  // 0.6.33: FREE DELIVERY — offered when the owner allows it (Manager → Settings / the web's owner rules). The cashier
  // still enters the fee (the rider is paid it from the drawer, as on every delivery); ticked, the customer pays none of it.
  const [freeDeliveryAllowed, setFreeDeliveryAllowed] = useState(false);
  const [freeDeliveryOver, setFreeDeliveryOver] = useState<number | null>(null);   // 0.6.33: free from this bill amount
  const [deliveryIsFree, setDeliveryIsFree] = useState(false);
  useEffect(() => {
    if (orderType !== 'delivery') return;
    posApi.pos.reversalRules().then((r) => {
      setFreeDeliveryAllowed(r.freeDeliveryAllowed === true);
      setFreeDeliveryOver(typeof r.freeDeliveryOver === 'number' && r.freeDeliveryOver > 0 ? r.freeDeliveryOver : null);
    }).catch(() => { /* not offered */ });
  }, [orderType]);
  const [deliveryMsg, setDeliveryMsg] = useState('');
  // The rider's fee (paid from the drawer) and what the CUSTOMER pays for delivery (0 when free).
  const riderFee = posFeatures.delivery_fee && orderType === 'delivery' ? cleanDeliveryFee(deliveryFee) : 0;
  // Free when the cashier ticks it (owner allows), or automatically from the owner's amount (the bill at Charge).
  const autoFree = riderFee > 0 && autoFreeDelivery(cartSubtotal(cart), freeDeliveryOver);
  const freeNow = riderFee > 0 && ((freeDeliveryAllowed && deliveryIsFree) || autoFree);
  const feeDue = freeNow ? 0 : riderFee;
  const [tableNumber, setTableNumber] = useState('');
  // Diners on this bill, for Average Per Cover. Dine-in only: a takeaway bag is
  // one transaction, not one diner, and a forced headcount there would fill APC
  // with numbers that mean nothing.
  const [covers, setCovers] = useState('');
  // Pre-assigned at first kitchen send / hold so the KOT and the final receipt
  // carry the same number; null until the ticket needs to exist.
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([]);
  const [showHeld, setShowHeld] = useState(false);
  const [kitchenMsg, setKitchenMsg] = useState('');
  // A shift somebody forgot to close. Checked on mount and hourly: a till left
  // running overnight would otherwise never re-check, and the whole point is
  // catching it before the next day's sales land on yesterday's reconciliation.
  // Trading-day gate. Polled because the block can begin without the cashier
  // doing anything: at midnight, an unclosed day becomes yesterday's.
  const [dayGate, setDayGate] = useState<{ canTrade: boolean; reason?: string;
    needsManager?: boolean; needsShift?: boolean; staleGrace?: string } | null>(null);
  const [staleShift, setStaleShift] = useState<null | {
    id: string; opened_at: string; hoursOpen: number; cashier_name: string; expectedCash: number | null; orders: number;
  }>(null);

  // Table map — synced reference data. Restaurants with tables configured
  // open on the map (like the web cashier); without tables, the product
  // grid + manual table number remains the flow.
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [pumps, setPumps] = useState<Pump[]>([]);
  const [view, setView] = useState<'tables' | 'pumps' | 'products'>('products');

  // Printing
  const { settings: printerSettings } = usePrinterSettings();
  const [showPrinters, setShowPrinters] = useState(false);
  const [showNewCustomer, setShowNewCustomer] = useState(false);   // A595 D1
  const [buyer, setBuyer] = useState<any>(null);   // A607: the customer's details for this sale (components/SaleCustomer.tsx)
  // Owner, 2026-11-04: the sale's customer's loyalty points before the sale — read when the payment screen opens (online
  // licence, online; null = show nothing). The sale never waits for it.
  const [loyaltyBefore, setLoyaltyBefore] = useState<LoyaltyBefore | null>(null);
  // Owner, 2026-11-04 (online licence, restaurants): Print bill's answer, and the Transfer table picker.
  const [billMsg, setBillMsg] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [canAddCustomer, setCanAddCustomer] = useState(false);

  // Payment state
  const [showPayment, setShowPayment] = useState(false);
  const [payStartsSplit, setPayStartsSplit] = useState(false);   // 2026-11-04: Split bill opens it on "Split the bill"
  // A552: On account on this till — offered?, and may the person signed in approve it themselves (read as Pay opens).
  const [onAccount, setOnAccount] = useState<{ offered: boolean; selfApproves: boolean; chosen?: boolean } | null>(null);
  useEffect(() => {
    if (!showPayment) return;
    let live = true;
    posApi.order.creditCustomers('').then((r) => { if (live) setOnAccount({ offered: !!r?.offered, selfApproves: !!r?.selfApproves, chosen: !!r?.chosenApprovers }); })
      .catch(() => { if (live) setOnAccount(null); });
    return () => { live = false; };
  }, [showPayment]);
  // A508: a sale under way (items in the cart, the payment screen open) — an update never installs on its own meanwhile.
  useEffect(() => { reportBusy({ cart: cart.length > 0, payment: showPayment }); }, [cart.length, showPayment]);
  useEffect(() => () => reportBusy({ cart: false, payment: false }), []);
  const [placing, setPlacing] = useState(false);
  // Synchronous double-charge guard. setPlacing(true) only disables the Pay
  // button on the NEXT render, leaving a one-frame window where a fast double-tap
  // fires handleCharge twice — two order numbers, two orders. A ref flips now, in
  // this tick, so the second tap returns immediately.
  const placingRef = useRef(false);
  const [payError, setPayError] = useState('');
  // Surfaced on the receipt screen when a ticket did not reach paper.
  const [printMsg, setPrintMsg] = useState('');
  const [reprintNote, setReprintNote] = useState('');
  // Custom tenders (A96), cached locally so they work offline. Refreshed on mount.
  const [customMethods, setCustomMethods] = useState<{ code: string; name: string }[]>([]);
  // A429: the payment methods this branch takes (null = not told yet = the catalogue's defaults).
  const [enabledMethods, setEnabledMethods] = useState<string[] | null>(null);
  // A619: the delivery platforms' prices this POS charges, and the file that prices with them — both read when the payment
  // screen opens (main checks the sale against the same); the file is not in the POS's first load.
  const [platformPrices, setPlatformPrices] = useState<unknown>(null);
  const [platformLib, setPlatformLib] = useState<PlatformLib | null>(null);
  // A445: the branch's offers (pulled with the menu; reloaded when it changes) and the clock they run by — the cart
  // applies them by themselves, offline too.
  const [offerList, setOfferList] = useState<{ offers: Offer[]; branchId: string | null }>({ offers: [], branchId: null });
  useEffect(() => {
    const load = () => { posApi.pos.offers().then(setOfferList).catch(() => { /* none until the next pull */ }); };
    load();
    return posApi.pos.onCatalogueChanged(load);
  }, []);
  const [offerClock, setOfferClock] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setOfferClock(new Date()), 30_000); return () => clearInterval(t); }, []);

  // Receipt state
  const [completedOrder, setCompletedOrder] = useState<any | null>(null);

  // Sync status
  const [syncStatus, setSyncStatus] = useState<{
    online: boolean; pendingCount: number; failedCount: number;
    failedReason?: string; failedSince?: string;
    parkedCount?: number; parkedReason?: string; lastSyncedAt?: string | null;
    // A501: the branch server's refusal (by reason) and this till's backlog for it — the manager's notice names both.
    nodeRefused?: SyncStatusLike['nodeRefused']; nodeBacklog?: SyncStatusLike['nodeBacklog'];
    cloudUnreachable?: SyncStatusLike['cloudUnreachable'];   // A529: "the cloud cannot be reached" in the quiet notice
    cloudLapsed?: SyncStatusLike['cloudLapsed'];   // A581: the business's cloud plan lapsed — the manager's notice says so
    cloudBackup?: SyncStatusLike['cloudBackup'];   // A601: the desktop-only cut-off — the manager's notice says so
  }>({ online: true, pendingCount: 0, failedCount: 0 });
  // A363: the manager's bottom notice (null when nothing waits); `noticeBusy` while its button runs.
  const notice = canSeeSync ? syncNotice(syncStatus) : null;
  // A601: the desktop-only notice closes with its button until the POS is opened again (then the usual notices show).
  const [backupNoticeClosed, setBackupNoticeClosed] = useState(false);
  const shownNotice = notice?.action === 'dismiss' && backupNoticeClosed ? syncNotice(syncStatus, new Date(), { backupNoticeClosed: true }) : notice;
  const [noticeBusy, setNoticeBusy] = useState(false);
  const runNotice = async () => {
    if (!shownNotice) return;
    if (shownNotice.action === 'dismiss') { setBackupNoticeClosed(true); return; }
    setNoticeBusy(true);
    try {
      if (shownNotice.action === 'retry-failed') await posApi.sync.retryFailed();
      else await posApi.sync.trigger();
    } catch { /* the refreshed status says what is still waiting */ }
    finally { setSyncStatus(await posApi.sync.status()); setNoticeBusy(false); }
  };
  // Shown after a retry, so the cashier learns whether it worked instead of
  // watching the same number sit there.
  const [retryMsg, setRetryMsg] = useState('');

  // Shift state
  const [showShift, setShowShift] = useState(false);
  const [shift, setShift] = useState<ZReport | null>(null);
  // A401: the shift was force-closed (or closed) on the web — the till closed it too; say so until dismissed.
  const [closedElsewhere, setClosedElsewhere] = useState<string | null>(null);
  useEffect(() => posApi.shift.onClosedElsewhere((e) => {
    setClosedElsewhere(e.message);
    posApi.shift.current().then(setShift).catch(() => setShift(null));
  }), []);
  // A465: the branch server recorded a cash in / out or expense on this drawer — its figures reload.
  useEffect(() => posApi.shift.onChangedElsewhere(() => {
    posApi.shift.current().then(setShift).catch(() => {});
  }), []);

  // Order history + void
  const [showHistory, setShowHistory] = useState(false);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [voidTarget, setVoidTarget] = useState<any | null>(null);
  // A444: the order opened from History — its items, sizes, extras, payments; Reprint and Void / Refund there too.
  const [detailId, setDetailId] = useState<string | null>(null);
  // 0.6.27: who sees what in History (per-client switches) and the cashier's filters / order.
  const [historyCanReprint, setHistoryCanReprint] = useState(true);
  const [historyOwnOnly, setHistoryOwnOnly] = useState(false);
  // A418: the total of what the filters show — a manager always; a cashier while the owner's switches are on.
  const [historyShowTotal, setHistoryShowTotal] = useState(false);
  // A428 (owner, 2026-10-09: "how can the cashier view menu description for ease of explaining to the customer?"):
  // the ⓘ on a tile opens the item's description — nothing is added to the order until the cashier says so.
  const [infoProduct, setInfoProduct] = useState<any | null>(null);
  // A566: "Check other branches" from the selling screen — A564's lookup (inventory.view + the online licence; a cashier
  // only looks, asking stays a manager's, inventory.transfer). The item it opened for, or null.
  const [canViewStock, setCanViewStock] = useState(false);
  // A578: menus by time of day — when the business day ends (pos:init), the manager's "Show all" for this session
  // (menu.edit, the menu permission), and the latest view for the scanner's listener (a ref, as A563's stock view).
  const [menuDayCutoff, setMenuDayCutoff] = useState(0);
  const [canShowAllMenus, setCanShowAllMenus] = useState(false);
  const [showAllMenus, setShowAllMenus] = useState(false);
  // A580: "Later" — any staff member sees the closed menus greyed (view only, nothing sold); this session only, never stored.
  const [laterMenus, setLaterMenus] = useState(false);
  const hoursRef = useRef<Pick<MenuHoursView<unknown, unknown>, 'asleep'> & { words?: PosHoursWords }>({ asleep: new Map() });
  /** A578: an item whose menu is outside its hours — scanned, searched for by its code, or tapped — is not sold; say why. */
  const refuseOutOfHours = (product: any): boolean => {
    const why = hoursRefusal(product, hoursRef.current, hoursRef.current.words, product?.name ? nameOf(product) : undefined);
    if (!why) return false;
    setFrozenFor(null);
    setFrozenNote(why);
    return true;
  };
  const onlineLicence = useOnlineLicence();
  const mayCheckBranches = mayCheckOtherBranches(onlineLicence, canViewStock);
  const [branchCheck, setBranchCheck] = useState<string | null>(null);
  const [historyMethod, setHistoryMethod] = useState('');
  const [historyType, setHistoryType] = useState('');
  const [historySort, setHistorySort] = useState<HistorySort>('time');
  // A438 (owner, 2026-10-10): a manager filters by who rang the sale up — cashier B selling on cashier A's shift is
  // still B's — alone or with the payment filter, and sees each cashier's sales by payment method ("By cashier").
  const [historyManager, setHistoryManager] = useState(false);
  const [historyCashier, setHistoryCashier] = useState('');
  const [showByCashier, setShowByCashier] = useState(false);
  // 0.6.30: the owner's void window (minutes; default 30) — History's Void / Refund label follows it.
  const [voidWindowMin, setVoidWindowMin] = useState(VOID_WINDOW_MIN);
  const loadHistory = async () => {
    const h = await posApi.pos.history();
    posApi.pos.reversalRules().then((r) => setVoidWindowMin(r.voidWindowMinutes)).catch(() => { /* the default */ });
    setRecentOrders(h.orders);
    setHistoryCanReprint(h.scope.canReprint);
    setHistoryOwnOnly(h.scope.ownOnly);
    setHistoryShowTotal(h.scope.showTotal === true);
    setHistoryManager(h.scope.manager === true);
  };

  // A355: only people who may void/refund (orders.void, or the owner) see History's reversal BUTTONS — the owner's
  // rule (A336): voids and refunds by owner / manager, cashiers neither. The cloud enforces it too.
  // A358 (0.6.19): History ITSELF is for everyone — 0.6.18 gated the History button on this too, and cashiers lost
  // their order list (owner: "The cashier should be able to see their orders", all orders).
  const canVoid = reverseRights.void || reverseRights.refund;   // A490: History's reversal column

  const currency = business.currency ?? 'KES';

  // A278: reload the catalogue (products, prices, combos, stations, rates) from the local DB.
  // Runs on mount AND whenever a background pull reports the catalogue changed, so a web edit
  // shows on the till without a restart. Cart lines are snapshots, so an in-progress sale is
  // unaffected — only the product grid and rates-for-new-items refresh.
  const loadCatalogue = useCallback(() => {
    posApi.pos.init().then(({ products, categories, menus: mn, businessDayCutoff: bdc, branchId, branchName: bn, vatRate, ctlRate, maxDiscountPct: mdp, comboItems: ci, kitchenCategories, stationRouting, receiptHeader: rh, receiptFooter: rf, scaleBarcodes: sb }: any) => {
      setProducts(products);
      setScaleSettings(sb && typeof sb === 'object' ? sb as ScaleSettings : null);   // A577
      setCategories(categories);
      setMenus(Array.isArray(mn) ? mn : []);   // A537 (a till before the menus pull: none)
      setMenuDayCutoff(Number(bdc) || 0);   // A578: a menu's hours past midnight belong to the night before
      setBranchId(branchId);
      if (typeof vatRate === 'number') setVatRateFromServer(vatRate);
      if (typeof ctlRate === 'number') setCtlRateFromServer(ctlRate);
      if (typeof mdp === 'number') setMaxDiscountPct(mdp);
      if (ci) setComboItems(ci as ComboMap);
      if (Array.isArray(kitchenCategories)) setKitchenCategoryIds(kitchenCategories);
      setBranchName((bn as string) ?? null);
      if (stationRouting && Array.isArray(stationRouting.stations)) setRouting(stationRouting);
      if (typeof rh === 'string') setReceiptHeader(rh);
      if (typeof rf === 'string') setReceiptFooter(rf);
    });
  }, []);

  // A278: refresh when main signals a catalogue change (a background pull applied a web edit).
  useEffect(() => posApi.pos.onCatalogueChanged(loadCatalogue), [loadCatalogue]);

  useEffect(() => {
    loadCatalogue();

    // Business mode from the device config written at install time.
    posApi.auth.getStaffSession().then(ss => {
      setCashierName(ss?.staff?.name ?? null);
      // Audit 2026-10-14: permissions are top-level on the session (auth:getStaffSession), never on `staff`. A490: the
      // one rule (lib/access.ts) — shifts.force_close; the main process checks the same key (shift:forceClose).
      setCanForceClose(can(ss, 'shifts.force_close'));
      setCanViewStock(can(ss, 'inventory.view'));   // A566: "Check other branches" (A564's key)
      setCanShowAllMenus(can(ss, 'menu.edit'));     // A578: "Show all" menus outside their hours (the menu permission)
      setCanAddCustomer(can(ss, 'customers.edit') || can(ss, 'customers.view'));   // A595 D1
    }).catch(() => {});
    posApi.pos.paymentMethods().then(setCustomMethods).catch(() => {});
    posApi.pos.paymentMethodsEnabled().then((r) => setEnabledMethods(r?.enabled ?? null)).catch(() => {});   // A429
    // NOT reserving a bill number here. See the reservedBill declaration.

    posApi.config.get().then(async cfg => {
      setDeviceName(cfg?.device_name ?? null);
      const f = modeFlags(cfg?.business_type);
      setFlags(f);
      setOrderType(f.defaultOrderType);
      if (f.isRestaurant) {
        setView('tables');                        // restaurants open on the map, not the grid
        let tbls = await posApi.pos.getTables().catch(() => [] as DiningTable[]);
        // First-login rescue: if the map is empty but we're online, pull once so
        // tables appear without the cashier having to press Sync.
        if (tbls.length === 0) {
          const st = await posApi.sync.status().catch(() => ({ online: false } as any));
          if (st.online) {
            await posApi.sync.trigger().catch(() => {});
            tbls = await posApi.pos.getTables().catch(() => [] as DiningTable[]);
          }
        }
        setTables(tbls);
      }

      if (f.isPetrol) {
        setView('pumps');                         // petrol opens on the pump grid
        let pmps = await posApi.pos.getPumps().catch(() => [] as Pump[]);
        // First-login rescue: pull once if empty and online, same as tables.
        if (pmps.length === 0) {
          const st = await posApi.sync.status().catch(() => ({ online: false } as any));
          if (st.online) {
            await posApi.sync.trigger().catch(() => {});
            pmps = await posApi.pos.getPumps().catch(() => [] as Pump[]);
          }
        }
        setPumps(pmps);
      }
    }).catch(() => { /* keep retail defaults */ });

    // Legacy tabs first: held orders moved from localStorage to SQLite (D2),
    // and a till upgraded mid-service must not lose its open tables. Idempotent,
    // so this is a no-op on every launch after the first.
    void importLegacyHeldOrders().then(() => listHeldOrders()).then(setHeldOrders);

    // Load current shift (if any) for the top-bar pill.
    posApi.shift.current().then(setShift).catch(() => setShift(null));

    // Poll sync status every 30s
    const poll = () => posApi.sync.status().then(setSyncStatus);
    poll();
    const interval = setInterval(poll, 30_000);

    // Real connectivity signal — the renderer is the only place Electron
    // reliably reports it. Coming back online triggers an immediate flush of
    // any queued offline orders (main runs syncAll and returns fresh status).
    const onOnline  = () => posApi.sync.notifyNetworkChange(true).then(setSyncStatus);
    const onOffline = () => posApi.sync.notifyNetworkChange(false).then(setSyncStatus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // ── Barcode / hardware scanner listener ────────────────────────────────────
  // Keyboard-wedge scanners fire characters at ~1ms intervals then send Enter.
  // Human typing is far slower — we reset the buffer after 80ms of silence.
  // Matches on product.barcode; falls back to PLU code search on the name.
  // Only active when the product grid is visible (not tables or pumps view)
  // and no modal is open that might consume keystrokes.
  // A577: a petrol station's shop sells scanned goods too — the scanner listens there while the shop's grid is showing
  // (never on the pump grid). A restaurant still taps (its weighed dishes ask for the weight).
  useEffect(() => {
    if (flags.isRestaurant || (flags.isPetrol && view !== 'products')) return; // these verticals use tap UI
    let buffer = '';
    let timer: ReturnType<typeof setTimeout>;

    const onKey = (e: KeyboardEvent) => {
      // Ignore if focus is inside an input/textarea (user is typing in search etc.)
      const tag = (document.activeElement as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Enter' && buffer.length > 2) {
        const scanned = buffer.trim();
        buffer = '';
        clearTimeout(timer);
        // A577: a weighing scale's label (21–29, the item's scale code and its price or weight inside) first — a code
        // starting 20 (ZapTill's own in-store codes) never is one. The newest handler, through a ref (this listener is
        // only renewed when the products change).
        if (scaleScanRef.current(scanned)) { setSearch(''); return; }
        // Match by barcode field first, then by PLU prefix in name
        const found = products.find(p =>
          (p as any).barcode === scanned ||
          (p as any).plu === scanned
        );
        if (found && found.status === 'active') {
          addSimple(found);
          // Clear the search box so the scanned item is visible in the grid
          setSearch('');
        } else {
          // Populate search so cashier can see "no match" and act
          setSearch(scanned);
        }
        return;
      }
      if (e.key.length === 1) {
        buffer += e.key;
        clearTimeout(timer);
        timer = setTimeout(() => { buffer = ''; }, 80);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(timer); };
  }, [products, flags.isRestaurant, flags.isPetrol, view]);

  // A519: a NEW sale (an empty cart with no open bill) needs "Sell" — a bill already open is finished whatever changed.
  const refuseNewSale = (): boolean => {
    if (canSell || cart.length > 0 || orderNumber) return false;
    setFrozenNote(w('sellRefusal'));
    return true;
  };

  // ── A577: items sold by weight ──────────────────────────────────────────────────────────────────────────────────
  // A weighed line is always a line of its own (two bags of beef are two weights, never "2"); its quantity is the weight
  // in kg, its price the price per kg, its amount from the keypad or the scale's label (shared/scaleBarcode.ts).
  const addWeighed = (product: any, line: WeighedLine) => {
    if (refuseOutOfHours(product)) return;
    if (refuseFrozen(product)) return;
    if (refuseNewSale()) return;
    if (refuseOutOfStock(product)) return;
    if (!(line.quantity > 0)) return;
    setCart(prev => [...prev, { product, quantity: line.quantity, selectedVariants: [], selectedModifiers: [], unitPrice: line.unitPrice,
      lineTotal: line.lineTotal, kotSent: false, sentQty: 0, lineId: newLineId(), measureUnit: weightUnitOf(product) }]);
  };
  /** A scanned code that is a scale label of one of this business's items → its line added; true = handled. */
  const scaleScan = (code: string): boolean => {
    const reading = scaleSettings ? parseScaleBarcode(code, scaleSettings) : null;
    if (!reading) return false;
    const product = findScaleProduct(products as any[], reading.itemCode);
    if (!product) { setSearch(code); setFrozenNote(w('noScaleCode', { code: reading.itemCode })); return true; }
    addWeighed(product, scaleLine(effectivePrice(product), reading));
    return true;
  };
  const scaleScanRef = useRef(scaleScan);
  scaleScanRef.current = scaleScan;

  const addSimple = (product: any) => {
    if (isSoldByWeight(product)) { if (!refuseOutOfHours(product) && !refuseFrozen(product) && !refuseNewSale()) setWeighFor(product); return; }   // A577: the weight first
    if (refuseOutOfHours(product)) return;   // A578: the scanner comes here — an asleep menu's item is refused, said why
    if (refuseFrozen(product)) return;
    if (refuseNewSale()) return;   // A519
    if (refuseOutOfStock(product)) return;   // A563
    setCart(prev => {
      // A367: never into a line that carries a note — "2 spicy" plus a tap is not 3 spicy; the tap is a new line.
      const existing = prev.find(i => i.product.id === product.id && i.selectedVariants.length === 0 && !i.notes);
      if (existing) {
        // 0.6.28: the line keeps what is already on a ticket (sentQty); the next send prints only the extra one.
        return prev.map(i => i === existing
          ? { ...i, sentQty: sentQtyOf(i), quantity: i.quantity + 1, lineTotal: i.unitPrice * (i.quantity + 1), kotSent: false }
          : i
        );
      }
      return [...prev, { product, quantity: 1, selectedVariants: [], selectedModifiers: [], unitPrice: effectivePrice(product), lineTotal: effectivePrice(product), kotSent: false, sentQty: 0, lineId: newLineId() }];
    });
  };

  const addConfigured = (product: any, selectedVariants: any[], selectedModifiers: any[], unitPrice: number, lineTotal: number) => {
    if (refuseNewSale()) { setVariantProduct(null); return; }
    setCart(prev => [...prev, { product, quantity: 1, selectedVariants, selectedModifiers, unitPrice, lineTotal, kotSent: false, sentQty: 0, lineId: newLineId() }]);
    setVariantProduct(null);
  };

  // Petrol: add a fuel line from a pump. quantity = litres at full precision so
  // the server (which recomputes price/litre × litres for the catalogue fuel
  // product) reconciles to exactly the amount entered. The fuel product is the
  // real catalogue product the pump points at, so product_id is valid.
  const addFuelLine = (pump: Pump, litres: number, amount: number) => {
    if (!pump.fuel_product_id) return;
    if (refuseNewSale()) return;   // A519
    const product = {
      id: pump.fuel_product_id,
      name: pump.fuel_product_name ?? 'Fuel',
      base_price: pump.price_per_litre ?? 0,
      categories: null,
    };
    setCart(prev => [...prev, {
      product,
      quantity: litres,
      selectedVariants: [],
      selectedModifiers: [],
      unitPrice: pump.price_per_litre ?? 0,
      lineTotal: amount,
      isFuel: true,
      pumpId: pump.id,   // survives to the order header — fuel reports key on it
      lineId: newLineId(),
    }]);
    // Owner, 2026-11-04: with the online licence the cloud is told the pump is dispensing (main checks the licence; the
    // answer is not waited for — offline or refused, the sale goes on).
    if (onlineLicence) void posApi.pos.activatePump(pump.id).catch(() => {});
  };

  // A588: the pumps with a fuel line on this sale (their cards say "In use").
  const pumpsOnSale = useMemo(() => new Set(cart.filter((i) => i.isFuel && i.pumpId).map((i) => String(i.pumpId))), [cart]);

  const handleTap = (product: any) => {
    if (refuseOutOfHours(product)) return;   // A578
    if (refuseFrozen(product)) return;
    if (refuseNewSale()) return;   // A519
    if (refuseOutOfStock(product)) return;   // A563
    if (product.has_variants || product.has_modifiers) {
      setVariantProduct(product);
    } else {
      addSimple(product);
    }
  };

  // 0.6.28: a line's quantity set to `newQty` (0 = gone). sentQty never exceeds what is left — after a kitchen void the
  // taken-back items are no longer on a ticket. kotSent = all of it is on one.
  const setLineQty = (lineId: string | undefined, newQty: number) => {
    setCart(prev => prev
      .map((item) => {
        if (item.lineId !== lineId) return item;
        const modTotal = item.selectedModifiers.reduce((s: number, m: any) => s + m.price, 0);
        const sent = Math.min(sentQtyOf(item), Math.max(0, newQty));
        return { ...item, quantity: newQty, lineTotal: (item.unitPrice + modTotal) * newQty, sentQty: sent, kotSent: newQty > 0 && sent >= newQty };
      })
      .filter(i => i.quantity > 0)
    );
  };

  // 0.6.28 — owner, 2026-10-01: sent items leave an order only as a recorded kitchen void (KitchenVoidModal: reason,
  // made or not, a manager with 'kitchen_void_approval'). `apply` runs once the void is recorded.
  const [kitchenVoid, setKitchenVoid] = useState<null | { title: string; lines: KitchenLinePayload[]; apply: () => void }>(null);

  // 0.6.28: sent orders not paid and not on a tab — on screen when the till restarted or crashed. They are listed with
  // the empty cart so they can be opened and charged (or voided); End Shift lists them too.
  const [lostKitchen, setLostKitchen] = useState<OpenKitchenOrder[]>([]);
  const refreshLostKitchen = () => {
    posApi.kitchen.open().then((r) => setLostKitchen((r?.all ?? []).filter((o) => !o.held))).catch(() => {});
  };
  useEffect(() => { refreshLostKitchen(); }, [orderNumber, heldOrders.length]);
  const openLostKitchen = (o: OpenKitchenOrder) => {
    if (cart.length > 0) return;
    setCart(o.lines.map((l): CartItem => {
      const it = (l.item && typeof l.item === 'object') ? (l.item as CartItem) : null;
      const lineTotal = Math.round(l.unit_price * l.qty * 100) / 100;
      return it
        ? { ...it, quantity: l.qty, lineTotal, sentQty: l.qty, kotSent: true, lineId: l.line_id }
        : { product: { id: l.product_id, name: l.product_name, base_price: l.unit_price }, quantity: l.qty,
            selectedVariants: [], selectedModifiers: [], unitPrice: l.unit_price, lineTotal, sentQty: l.qty, kotSent: true,
            lineId: l.line_id };
    }));
    setOrderNumber(o.order_number);
    const t = o.order_type;
    setOrderType(t === 'dine_in' || t === 'takeaway' || t === 'delivery' || t === 'retail' ? t : flags.defaultOrderType);
    setTableNumber(o.table_number ?? '');
    setView('products');
  };
  const linePayload = (item: CartItem, qty: number): KitchenLinePayload => {
    const unit = item.quantity > 0 ? item.lineTotal / item.quantity : item.unitPrice;
    return {
      line_id: item.lineId ?? '', product_id: item.product?.id ?? null, product_name: item.product?.name ?? 'Item',
      unit_price: Math.round(unit * 100) / 100, qty,
      item: { ...item, quantity: qty, lineTotal: Math.round(unit * qty * 100) / 100, comboComponents: comboItems[item.product?.id] ?? undefined },
    };
  };

  const updateQty = (index: number, delta: number) => {
    const item = cart[index];
    if (!item || item.isFuel) return;   // fuel qty is litres — re-enter via pump, not stepper
    if (item.measureUnit) return;   // A577: a weight is weighed again (✕ and add it again), not stepped
    if (delta > 0 && refuseOutOfStock(item.product)) return;   // A563: one more than the branch is known to have
    const newQty = item.quantity + delta;
    const back = voidQtyFor(item, newQty);
    if (back > 0) {
      setKitchenVoid({ title: w('takeBack', { qty: back, name: nameOf(item.product) }), lines: [linePayload(item, back)],
                       apply: () => setLineQty(item.lineId, newQty) });
      return;
    }
    setLineQty(item.lineId, newQty);
  };

  const removeItem = (index: number) => {
    const item = cart[index];
    if (!item) return;
    const sent = sentQtyOf(item);
    if (sent > 0) {
      setKitchenVoid({ title: w('removeName', { name: nameOf(item.product) }), lines: [linePayload(item, sent)],
                       apply: () => setLineQty(item.lineId, 0) });
      return;
    }
    setCart(prev => prev.filter((_, i) => i !== index));
  };

  // The order surface back to empty. Internal: after a sale, a hold, or a kitchen void of everything sent.
  const resetOrder = () => { setCart([]); setOrderNumber(null); setTableNumber(''); setCovers(''); setKitchenMsg(''); setKotCount(0); setDeliveryPerson(''); setDeliveryFee(''); setDeliveryIsFree(false); setDeliveryMsg(''); setOrderNote(''); setBuyer(null); setBillMsg(''); };

  // Transfer table (owner, 2026-11-05): a dine-in order the kitchen has already had tells the kitchen it moved — what it
  // has of the order, again under MOVED with the table it left (kitchen:move), so the food goes to the right table.
  const moveTable = async (to: string) => {
    const from = tableNumber;
    setTableNumber(to);
    if (!orderNumber || !from || !anySent(cart)) { setBillMsg(w('moved', { table: to })); return; }
    try {
      const r = await posApi.kitchen.move({ order_number: orderNumber, from, to });
      setBillMsg(!r.printed ? w('moved', { table: to })
        : r.skipped.length ? w('movedSkipped', { table: to, stations: r.skipped.join(', ') })
        : w('movedPrinted', { table: to }));
    } catch {
      setBillMsg(w('movedFailed', { table: to }));
    }
  };

  // The Clear button. 0.6.28: an order with items on a kitchen ticket is cleared only by voiding them — Clear was the
  // quiet way to make a sent (and paid-in-cash) order disappear. Hold keeps it instead.
  const clearCart = async () => {
    const sent = cart.filter((i) => sentQtyOf(i) > 0);
    if (!sent.length) { resetOrder(); return; }
    // A461: items the kitchen has are cleared ONLY by a kitchen void — even when the order has lost its number (a table
    // or takeaway switch whose auto-hold did not take it): it used to reset quietly then, with no void and no manager.
    if (!orderNumber) await ensureOrderNumberAsync();
    setKitchenVoid({ title: w('clearTheOrder'), lines: sent.map((i) => linePayload(i, sentQtyOf(i))), apply: resetOrder });
  };

  // A367: a note on one line. 0.6.28: only on a line the kitchen has not seen — a changed note used to un-send the whole
  // line, and the kitchen cooked it again. A new instruction for a sent dish is a new line (or a word with the kitchen).
  const setLineNote = (index: number, note: string | null) => {
    const item = cart[index];
    if (item && sentQtyOf(item) > 0) {
      setKitchenMsg(w('lineWithKitchen'));
      return;
    }
    setCart(prev => prev.map((it, i) => i === index && (it.notes ?? null) !== note ? { ...it, notes: note } : it));
  };

  // ── Restaurant: kitchen / tabs ─────────────────────────

  // The KOT and the receipt must show the same number, so it's assigned the
  // first time either the kitchen or a hold needs it and reused at charge.
  // Draw the reserve as soon as there is something to sell, and only then. By
  // the time any consumer fires, the cashier has added an item and reached for
  // another button — the reserve is a local SQLite round trip, so it has landed.
  useEffect(() => {
    if (cart.length > 0 && !reservedBill && !orderNumber) {
      posApi.orders.nextBillNumber().then(setReservedBill).catch(e => {
        // Best-effort — charge falls back to reserving at pay time — but a
        // silent swallow hid that the reservation never landed. Surface it; the
        // double-charge guard now lives on placingRef, not on this succeeding.
        console.warn('[pos] bill-number reservation failed:', e?.message ?? e);
      });
    }
  }, [cart.length, reservedBill, orderNumber]);

  /**
   * Async form, for callers that can await one. Guarantees a terminal-prefixed
   * number even if the reserve has not landed — the sync fallback returns the old
   * unprefixed ORD- form, which is precisely the A7 gap fixed earlier today, and
   * the charge path must never reintroduce it.
   */
  const ensureOrderNumberAsync = async (): Promise<string> => {
    if (orderNumber) return orderNumber;
    if (reservedBill) return ensureOrderNumber();
    try {
      const n = await posApi.orders.nextBillNumber();
      if (n) { setOrderNumber(n); return n; }
    } catch { /* fall through to the sync path */ }
    return ensureOrderNumber();
  };

  useEffect(() => {
    const check = () => posApi.shift.stale().then(setStaleShift).catch(() => {});
    check();
    const t = setInterval(check, 60 * 60 * 1000);
    return () => clearInterval(t);
  }, [shift]);

  // Checked every minute, not hourly: an unclosed day starts blocking the moment
  // the date rolls over, and a cashier who has just been locked out needs to know
  // now rather than when they next try to take payment.
  useEffect(() => {
    const check = () => posApi.day.gate().then(setDayGate).catch(() => {});
    check();
    const t = setInterval(check, 60 * 1000);
    return () => clearInterval(t);
  }, [shift, showShift]);

  const blocked = dayGate ? !dayGate.canTrade : false;
  // Two obstructions with different remedies. Conflating them was the first
  // release's mistake: a cashier with no drawer open saw nothing, rang a basket,
  // and met the refusal at payment.
  const needsShift = !!dayGate?.needsShift;
  const needsManager = !!dayGate?.needsManager;
  // 24-hour grace (A104): an unclosed prior day, but still trading behind a
  // reminder. Amber, not the red hard block — the till is not stopped.
  const staleGrace = dayGate?.staleGrace;

  const ensureOrderNumber = (): string => {
    if (orderNumber) return orderNumber;
    // Terminal-prefixed number from the reserve; generateOrderNumber() is only
    // a fallback for the window before the first reserve lands.
    const n = reservedBill ?? generateOrderNumber();
    setOrderNumber(n);
    // Consumed. Deliberately NOT replaced here — the next order draws its own
    // when its first item is added. Pre-fetching a replacement is what made an
    // abandoned cart, or a visit to the manager screen, cost a number.
    setReservedBill(null);
    return n;
  };

  // Owner, 2026-11-04: courses (a course per line, Held / Fires now, Fire <course>) — a restaurant with the online licence.
  const coursesOn = flags.isRestaurant && onlineLicence;
  const unsentCount = cart.filter(i => unsentQtyOf(i) > 0 && !isHeld(i, coursesOn)).length;
  // 0.6.28 ('pay_before_kitchen'): takeaway, delivery and counter orders reach the kitchen only when paid.
  const maySend = maySendBeforePay(posFeatures.pay_before_kitchen, flags.isRestaurant ? orderType : 'retail');

  // `atPayment`: the charge sends what is left of an order already partly sent — even where 'pay_before_kitchen' would
  // not offer the button (it is being paid now), and a held course too (what is paid for reaches the kitchen).
  // `from`: the cart to send from (Fire <course> passes the cart with that course just fired).
  const handleSendToKitchen = async (atPayment = false, from: CartItem[] = cart) => {
    if (!maySend && !atPayment) { setKitchenMsg(w('sendsAtPay')); return; }
    // 0.6.28: only what the kitchen has not had — quantity − sentQty — and every line gets an id for the ledger.
    const withIds = from.map(i => i.lineId ? i : { ...i, lineId: newLineId() });
    if (withIds.some((i, k) => i !== from[k])) setCart(withIds);
    const unsent = withIds.filter(i => unsentQtyOf(i) > 0 && (atPayment || !isHeld(i, coursesOn)))
      .map(i => ({ item: i, qty: unsentQtyOf(i) }));
    if (unsent.length === 0) return;
    const num = await ensureOrderNumberAsync();
    setKitchenMsg('');

    // ── Only ONE printing system may run ────────────────────────────────────
    // When thermal printing is switched on for this terminal, main queues the
    // kitchen and dispatch tickets through the ESC/POS spool as part of
    // order:create. If this HTML path also ran, the kitchen would get the same
    // ticket twice and cook it twice — a worse failure than either system on
    // its own, and one that only shows up during a real service.
    //
    // The old path is NOT deleted. It is the fallback, and it stays until a
    // real service has gone through the thermal one on this hardware. Untick
    // the box on the Printers screen and this runs again exactly as before.
    try {
      // 0.5.27 — the HTML sale path is gone, so there is no longer a fallback
      // to guard against. This used to test canPrint('kitchen') and fall through
      // to HTML when nothing was bound (register D8: kitchen bound but dispatch
      // not meant a dispatch slip printed on NEITHER system, silently).
      //
      // With one path, an unbound station has to REPORT rather than be routed
      // around — printProduction returns the stations it skipped and those are
      // surfaced below, which is the behaviour D8 was missing.
      {
        // Queue the kitchen and dispatch tickets NOW.
        //
        // This used to do nothing but mark the lines sent, because main queued
        // every ticket at order:create — which happens at PAYMENT. The kitchen
        // therefore learned about an order only after the customer had settled
        // the bill, so nothing was cooking while they paid. The whole point of
        // a kitchen ticket is that it goes first.
        //
        // Only the UNSENT lines are sent, so a second course added later does
        // not reprint the first.
        const result = await window.swiftpos.escpos.printProduction({
          order_number: num,
          order_type:   flags.isRestaurant ? orderType : 'retail',
          table_number: orderType === 'dine_in' ? tableNumber : undefined,
          items: unsent.map(({ item, qty }) => ({
            product: {
              id: item.product.id,
              name: item.product.name,
              category_id: item.product.category_id ?? item.product.categories?.id ?? null,
              categories: item.product.categories ?? null,
              description: item.product.description ?? null,
            },
            unitPrice: item.unitPrice,
            quantity: qty,
            lineTotal: item.quantity > 0 ? (item.lineTotal / item.quantity) * qty : item.lineTotal,
            selectedVariants: item.selectedVariants,
            selectedModifiers: item.selectedModifiers,
            comboComponents: comboItems[item.product.id] ?? undefined,
            notes: item.notes ?? null,   // A367
            ...(item.course ? { course: item.course } : {}),   // owner 2026-11-04: the course's heading on the ticket
          })),
          notes: orderNote.trim() || null,   // A367: the order's note heads the ticket
        });

        // 0.6.28: the ledger — what is on a ticket now stays on record until it is paid or voided (kitchen_lines).
        let ledgerMsg = '';
        try {
          await posApi.kitchen.sent({
            order_number: num, lines: unsent.map(({ item, qty }) => linePayload(item, qty)),
            order_type: flags.isRestaurant ? orderType : 'retail', table_number: orderType === 'dine_in' ? tableNumber : undefined,
          });
        } catch { ledgerMsg = w('notRecorded'); }

        const sentIds = new Map(unsent.map(({ item }) => [item.lineId, item.quantity]));
        setCart(prev => prev.map(i => {
          const q = sentIds.get(i.lineId);
          if (q === undefined) return i;
          const sent = Math.min(i.quantity, Math.max(sentQtyOf(i), q));
          return { ...i, sentQty: sent, kotSent: sent >= i.quantity };
        }));
        setKotCount(n => n + 1);

        // D8, closed. A station with no printer bound is NAMED, not skipped in
        // silence. "Sent to kitchen" while a dispatch slip went nowhere is how a
        // bag leaves with items missing.
        const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
        setKitchenMsg((skipped.length
          ? w('sentSkipped', { count: unsent.length, stations: skipped.join(', ') })
          : w('sentOk', { count: unsent.length })) + ledgerMsg);
        return;
      }
    } catch (err: any) {
      // There is no fallback to fall back TO. Report it rather than swallow it —
      // the cashier needs to know the kitchen did not hear about this order.
      setKitchenMsg(w('kitchenFailed', { error: err?.message ?? w('unknownError') }));
      return;
    }

  };

  // Owner, 2026-11-04: Fire <course> — its held lines go to the kitchen now (under the course's heading).
  const fireCourse = (course: string) => {
    const next = firedCourse(cart, course);
    setCart(next);
    void handleSendToKitchen(false, next);
  };
  const setLineCourse = (index: number, course: string) =>
    setCart(prev => prev.map((it, i) => (i === index ? withCourse(it, course) : it)));
  const toggleLineHold = (index: number) => setCart(prev => prev.map((it, i) => (i === index ? toggledHold(it) : it)));

  const handleHold = async () => {
    if (cart.length === 0) return;
    await autoHold();
    if (flags.isRestaurant) setView('tables');
  };

  // Parks the current cart as a tab (label from table/takeaway context) and
  // resets the order surface. Shared by Hold, back-to-tables, and table switch.
  const autoHold = async () => {
    if (cart.length === 0) return;
    const num = ensureOrderNumber();
    const label = orderType === 'dine_in'
      ? `Table ${tableNumber || '?'}`
      : orderType === 'delivery'
        ? `Delivery ${deliveryPerson.trim() || num.slice(-4)}`
        : `Takeaway ${num.slice(-4)}`;
    await holdOrder({ orderNumber: num, label, orderType, tableNumber, cart, deliveryPerson: deliveryPerson.trim() || undefined,
      orderNote: orderNote.trim() || undefined, deliveryFee: cleanDeliveryFee(deliveryFee) || undefined,
      deliveryFree: deliveryIsFree || undefined });
    setHeldOrders(await listHeldOrders());
    resetOrder();   // held, not cleared — its sent items stay on the ledger with the tab
    setOrderType(flags.defaultOrderType);
  };

  // ── Table map ──────────────────────────────────────────

  // Free table → fresh dine-in order bound to it. Occupied → recall its tab.
  // Any in-progress cart is auto-held first, so switching tables mid-order
  // behaves like parking one tab and opening another — nothing is lost.
  const handleTableTap = async (table: DiningTable, tab: HeldOrder | null) => {
    await autoHold();
    if (tab) {
      const held = await recallHeldOrder(tab.id);
      if (held) {
        setCart(withLineIds(held.cart));
        setOrderType(held.orderType);
        setDeliveryPerson(held.deliveryPerson ?? '');
        setDeliveryFee(held.deliveryFee ? String(held.deliveryFee) : '');
        setDeliveryIsFree(held.deliveryFree === true);   // 0.6.33
        setOrderNote(held.orderNote ?? '');
        setTableNumber(held.tableNumber);
        setOrderNumber(held.orderNumber);
        setHeldOrders(await listHeldOrders());
      }
    } else {
      setOrderType('dine_in');
      setTableNumber(table.name);
      setOrderNumber(null);
    }
    setView('products');
  };

  const handleTakeaway = async () => {
    await autoHold();
    setOrderType('takeaway');
    setTableNumber('');
    setOrderNumber(null);
    setView('products');
  };

  // The in-order Dine in / Takeaway toggle (right-hand panel, visible even while
  // the table map is up). Takeaway has no table, so picking it releases any table
  // binding and drops to the product grid to ring the order up — otherwise the
  // cashier is left looking at the table map with nothing happening. Switching to
  // Dine in with no table chosen and an empty cart opens the map to pick one;
  // mid-order it leaves the view alone.
  const chooseOrderType = (val: 'dine_in' | 'takeaway' | 'delivery') => {
    setOrderType(val);
    if (val !== 'delivery') { setDeliveryPerson(''); setDeliveryFee(''); setDeliveryIsFree(false); setDeliveryMsg(''); }
    if (val === 'delivery') {
      setTableNumber('');
      setView('products');
    } else if (val === 'takeaway') {
      setTableNumber('');
      setView('products');
    } else if (flags.isRestaurant && tables.length > 0 && !tableNumber && cart.length === 0) {
      setView('tables');
    }
  };

  // One automatic rescue sync per session if the map opens empty — covers
  // "configured tables on the web after the till booted" without any manual
  // Sync press. (PIN login and the 10-min cycle also pull automatically.)
  const tablesRescueSyncRef = useRef(false);

  const handleBackToTables = async () => {
    await autoHold();    // never lose an in-progress order
    // Cheap local read — picks up tables that a background sync pulled in
    // since the app booted, without requiring a manual Sync press.
    posApi.pos.getTables().then(tbls => {
      setTables(tbls);
      if (tbls.length === 0 && syncStatus.online && !tablesRescueSyncRef.current) {
        tablesRescueSyncRef.current = true;
        posApi.sync.trigger()
          .then(() => posApi.pos.getTables().then(setTables))
          .catch(() => {});
      }
    }).catch(() => {});
    setView('tables');
  };

  const handleRecall = async (id: string) => {
    if (cart.length > 0) return; // guarded in the modal too
    const held = await recallHeldOrder(id);
    if (!held) return;
    setCart(withLineIds(held.cart));
    setOrderType(held.orderType);
    setDeliveryPerson(held.deliveryPerson ?? '');
    setDeliveryFee(held.deliveryFee ? String(held.deliveryFee) : '');
    setDeliveryIsFree(held.deliveryFree === true);   // 0.6.33
    setOrderNote(held.orderNote ?? '');
    setTableNumber(held.tableNumber);
    setOrderNumber(held.orderNumber);
    setHeldOrders(await listHeldOrders());
    setShowHeld(false);
    setView('products');
  };

  const handleDeleteHeld = async (id: string) => {
    // 0.6.28: main refuses a tab with items on a kitchen ticket — recall it and void them.
    try { await deleteHeldOrder(id); }
    catch (e: any) { window.alert(e?.message ?? w('tabNotDeleted')); return; }
    setHeldOrders(await listHeldOrders());
  };

  // Was hardcoded to 16, which computed the wrong tax for any business on a
  // different rate — in the payment modal, the on-screen total AND the printed
  // receipt — while the server recomputed correctly on push, so the paper and
  // the database silently disagreed. Falls back to 16 only until the first sync.
  const vatRate = vatRateFromServer ?? 16;
  // Defaults to 0 — a business not registered for the levy must never be charged
  // it, so the safe fallback is 'no levy', unlike VAT where 16 is the norm.
  const ctlRate = ctlRateFromServer;
  const subtotal = cartSubtotal(cart);
  // A445: what the offers take off this cart (shared/offers.ts — the same rules the cloud checks the sale with).
  const offersOn = useCallback((lines: CartItem[]) => applyOffers(lines.map((i, n) => ({
    key: i.lineId ?? String(n),
    product_id: i.product?.id ?? null,
    category_id: i.product?.category_id ?? i.product?.categories?.id ?? null,
    unit_price: i.quantity > 0 ? i.lineTotal / i.quantity : 0,
    quantity: i.quantity,
  })), offerList.offers, { at: offerClock, branchId: offerList.branchId }), [offerList, offerClock]);
  const offerResult = useMemo(() => offersOn(cart), [cart, offersOn]);
  // A619: the cart at a delivery platform's prices for the payment screen, its offers recomputed on them.
  // Null until the pricing file has loaded (the payment screen then waits before charging a platform).
  const platformCart = useCallback((platform: string): PlatformCart | null => {
    if (!platformLib) return null;
    const pricing = platformLib.cleanPricing(platformPrices);
    const q = platformLib.platformQuote(cart, platform, pricing);
    return q ? { ...q, offers: offersOn(q.lines).applied, record: platformLib.platformRecord(platform, pricing, q.uplift),
      label: platformLib.changesText(q.changes, payW) } : null;
  }, [cart, platformPrices, platformLib, offersOn, payW]);
  // A619: the platform prices as they are on this POS now, each time the payment screen opens (and the file, once).
  useEffect(() => {
    if (!showPayment) return;
    posApi.pos.paymentMethodsEnabled().then((r) => setPlatformPrices(r?.platformPrices ?? null)).catch(() => {});
    if (!platformLib) import('@zaptill/core/platformPrices').then((m) => setPlatformLib(m)).catch(() => {});
  }, [showPayment]);   // eslint-disable-line react-hooks/exhaustive-deps
  const loyaltyCustomer: string | null = onlineLicence ? (buyer?.sale?.customer_id ?? null) : null;
  useEffect(() => {
    setLoyaltyBefore(null);
    if (!showPayment || !loyaltyCustomer) return;
    let live = true;
    posApi.customerDetails.loyaltyPoints(loyaltyCustomer).then((r) => { if (live) setLoyaltyBefore(r); }).catch(() => {});
    return () => { live = false; };
  }, [showPayment, loyaltyCustomer]);
  const offerOff = offerResult.total;
  const toPay = Math.round((subtotal - offerOff) * 100) / 100;
  const { vat: vatAmount, ctl: ctlAmount } = extractTaxes(toPay, vatRate, ctlRate);

  // A606: the customer screen (a dual-screen POS) follows the sale — idle, the items as they are rung up, the payment,
  // "Thank you". Only these fields leave; main cleans them again (customerScreen.ts) before the customer screen sees them.
  const [payView, setPayView] = useState<PayDraft | null>(null);
  useEffect(() => { if (!showPayment) setPayView(null); }, [showPayment]);
  useEffect(() => {
    const v = { paid: completedOrder?.payment ?? null, paying: showPayment, cart, pay: payView, mode: flags.mode, currency,
      table: flags.isRestaurant && orderType === 'dine_in' ? tableNumber : null, byLine: offerResult.byLine, subtotal, toPay, offerOff };
    void loadDisplayFeed().then((m) => m.feedCustomerDisplay(v)).catch(() => {});
  }, [cart, completedOrder, showPayment, payView, flags.mode, currency, tableNumber, orderType, offerResult, subtotal, toPay, offerOff]);
  useEffect(() => () => { void loadDisplayFeed().then((m) => m.feedCustomerDisplay(null)).catch(() => {}); }, []);

  // ── Payment ────────────────────────────────────────────

  /** Charge (or, 2026-11-04, Split bill: the payment screen opens on "Split the bill"). */
  const openPayment = (split: boolean) => {
    // 0.6.27: with the 'delivery_fee' switch a delivery needs its rider and its fee before payment (0.6.33: a free delivery
    // too — the rider is still paid it).
    const problem = deliveryProblem(posFeatures.delivery_fee, orderType, deliveryPerson, deliveryFee);
    if (problem) { setDeliveryMsg(problem); return; }
    setPayStartsSplit(split);
    setShowPayment(true);
  };

  /** A cart line as the sale (order:create) and Print bill send it to main — the receipt and the tickets print from it. */
  const saleLine = (item: CartItem) => ({
    product: {
      id: item.product.id,
      name: item.product.name,
      // category_id is the field a desktop product actually carries;
      // `categories` is the nested shape the WEB catalogue returns and is
      // undefined here. Sending only the latter meant every line arrived
      // at the ticket router with no category, so nothing could be routed
      // to the kitchen and the kitchen ticket printed "0 items to cook".
      category_id: item.product.category_id ?? item.product.categories?.id ?? null,
      categories: item.product.categories ?? null,
      // Last-resort composition for a menu that was typed as flat products
      // with a line of prose — see escposBridge.describeFromText.
      description: item.product.description ?? null,
    },
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    lineTotal: item.lineTotal,
    ...(item.measureUnit ? { measureUnit: item.measureUnit } : {}),   // A577: the receipt's "0.452 kg @ 650/kg"
    selectedVariants: item.selectedVariants,
    selectedModifiers: item.selectedModifiers,
    // What a combo is actually made of. Without these a combo reaches the
    // kitchen as one opaque line and the cooks cannot see the 3PC Chicken
    // inside it.
    comboComponents: comboItems[item.product.id] ?? undefined,
    // A367: the line's note — kitchen ticket, receipt, the till's order_items.notes and the cloud's.
    notes: item.notes ?? null,
    ...(item.course ? { course: item.course } : {}),   // owner 2026-11-04: a course's heading on a ticket printed at payment
  });

  // Owner, 2026-11-04 (restaurants); CORE 2026-12-04 (no online licence needed): Print bill — the open order's bill before
  // payment on this POS's receipt printer (main prints it under "BILL - NOT A RECEIPT", no bill number, no payments).
  // Nothing is saved.
  const printBill = async () => {
    setBillMsg('');
    const r = await posApi.escpos.printBill({
      order_type: orderType,
      table_number: orderType === 'dine_in' ? tableNumber : undefined,
      delivery_person: orderType === 'delivery' ? (deliveryPerson.trim() || null) : null,
      ...(riderFee > 0 ? { delivery_fee: riderFee, ...(freeNow ? { delivery_free: true } : {}) } : {}),
      items: cart.map(saleLine),
      total: toPay,
      discount_amount: offerOff,
      offers: offerResult.applied.map((o) => ({ name: o.name, amount: o.amount })),
      notes: orderNote.trim() || null,
    }).catch((e: any) => ({ ok: false, error: e?.message ?? w('billNotPrinted') }));
    setBillMsg(r.ok ? w('billPrinting') : (sayText(r.error) || w('billNotPrinted')));
  };

  const handleCharge = async (payment: PaymentResult) => {
    if (!branchId) return;
    // Return before any await — this is the whole point of the ref (see decl).
    if (placingRef.current) return;
    placingRef.current = true;
    setPlacing(true);
    setPayError('');

    try {
      // Reuse the KOT's number if one was assigned; otherwise take the terminal-
      // prefixed reserve now.
      //
      // This used to fall straight through to generateOrderNumber(), which mints
      // the old unprefixed ORD-<ts>-<rand> form. ensureOrderNumber() is only
      // reached from Send to kitchen and from hold, so an order that was rung and
      // charged directly — every counter sale on the pay-first path this pilot is
      // configured for — got an unprefixed number. That is A7 not applying to the
      // common case, and it removes exactly the cross-till collision protection
      // the terminal prefix exists to provide.
      //
      // Inside the try so a failure here also resets placing in finally, instead
      // of leaving the till wedged with the Pay button disabled forever.
      const num = await ensureOrderNumberAsync();

      // 0.6.28: an order partly sent to the kitchen sends the rest now, so nothing paid for is missed by the kitchen
      // (kot_sent used to stop every production ticket at payment, the unsent lines' too).
      const someSent = anySent(cart);
      if (someSent && cart.some(i => unsentQtyOf(i) > 0)) await handleSendToKitchen(true);

      const created = await posApi.order.create({
        branch_id: branchId,
        order_number: num,
        // Production tickets already queued by Send to kitchen, so order:create
        // prints the RECEIPT only. Without this the kitchen gets a second copy
        // of everything at payment.
        kot_sent: someSent,
        // A456: this till's receipt copies (Settings › Printers: 1 customer, 2 customer + merchant) — the thermal printer too.
        receipt_copies: printerSettings.copies === 2 ? 2 : 1,
        order_type: flags.isPetrol ? 'fuel_sale' : flags.isRestaurant ? orderType : 'retail',
        delivery_person: orderType === 'delivery' ? (deliveryPerson.trim() || null) : null,
        // 0.6.27: the fee on top of the bill ('delivery_fee' switch) — in the legs like the tip; the till pays the rider it.
        // 0.6.33: on a FREE delivery the fee is still the rider's (the drawer pays it) but not in the customer's legs.
        ...(riderFee > 0 ? { delivery_fee: riderFee, ...(freeNow ? { delivery_free: true } : {}) } : {}),
        subtotal: payment.platform?.platformSubtotal ?? subtotal,   // A619: at the platform's prices when it is one
        // A619: the platform whose prices these are — main checks each line against this POS's rules, the cloud again.
        ...(payment.platform ? { price_list: payment.platform.platform } : {}),
        discount_amount: payment.discountAmount,
        // A445: the part offers took off, and which — the cloud checks them against its own prices.
        ...(payment.offerDiscount > 0 ? { offer_discount: payment.offerDiscount, offers: payment.offers } : {}),
        // The BILL, excluding tip. The tip rides in tip_amount and shows up in
        // the payment legs, which reconcile to total + tip (migration 66).
        tip_amount: payment.tipAmount,
        vat_amount: payment.vatAmount,
        ctl_amount: payment.ctlAmount,
        total: payment.total,
        covers: orderType === 'dine_in' ? Math.max(1, Number(covers) || 1) : 1,
        // Pump attribution: first fuel line's pump. Dropped here previously —
        // the column existed in both databases and nothing ever wrote it,
        // which is why fuel reports read zero (audit backlog, rode along with
        // this rebuild as planned).
        pump_id: cart.find(i => i.isFuel && i.pumpId)?.pumpId ?? null,
        items: (payment.platform?.lines ?? cart).map((item, idx) => ({
          ...saleLine(item),
          // A619: the line as it was rung (normal prices) — main re-derives the platform's price from it; never leaves main.
          ...(payment.platform && item.product?.id ? { normal: { unitPrice: cart[idx].unitPrice, modifiers: cart[idx].selectedModifiers.map((m) => m.price) } } : {}),
        })),
        // A367: the note on the whole order.
        notes: orderNote.trim() || null,
        ...buyer?.sale,   // A607: the name, the buyer's KRA PIN (eTIMS), the saved customer
        payments: payment.legs,
        // A552: a sale on account — the customer; the approver's PIN when the seller does not approve it themselves.
        ...(payment.credit ? { customer_id: payment.credit.customerId, ...(payment.credit.pin ? { credit_pin: payment.credit.pin } : {}) } : {}),
      });

      setCompletedOrder({ orderNumber: created?.orderNumber || num, payment,   // A503 (E1): the final number (A500 may renumber)
        tableNumber, orderType, deliveryPerson: deliveryPerson.trim(), deliveryFree: freeNow,
        loyalty: loyaltyBefore ? pointsAfterSale(loyaltyBefore, payment.total) : null });   // owner 2026-11-04
      setShowPayment(false);
      loadStockView();   // A563: this sale took its tracked items off this till's levels
      // A349: the sale is saved either way; a ticket that could not be produced is said, never left to the log.
      const failed = Array.isArray(created?.printFailed) ? created.printFailed : [];
      setPrintMsg(failed.length
        ? `The sale is saved, but this did not print: ${failed.join(', ')}. Check the printer — a manager can reprint it from History.`
        : '');

      // Refresh sync status
      posApi.sync.status().then(setSyncStatus);
    } catch (err: any) {
      setPayError(err.message ?? w('payFailed'));
    } finally {
      setPlacing(false);
      placingRef.current = false;
    }
  };

  const handleNewOrder = () => {
    resetOrder();   // the sale is rung: its sent items are paid for
    refreshLostKitchen();
    setCompletedOrder(null);
    setPayError('');
    setPrintMsg('');
    setOrderType(flags.defaultOrderType);
    if (flags.isRestaurant) setView('tables');
    if (flags.isPetrol) setView('pumps');
  };

  // A470 (speed): the grid's list is worked out when what it depends on changes — the catalogue, the category, the
  // search, petrol, the day — not on every render. The POS re-renders on each cart tap, each keystroke in a cart field,
  // the 30-s sync poll and the offer clock; with 1,000+ products that was a full filter (a lower-casing per product)
  // every time. `gridDay` keeps the chosen-days rule (onGrid) turning over at midnight, as it did.
  const gridDay = offerClock.toDateString();
  // A537 (owner, 2026-10-20: "the menu categories at the top, can we add them to the left like a hamburger, which can
  // collapse, and it should start collapsed by default?"): the category row became a left panel behind ☰ — collapsed at
  // start, pinned open if the cashier pins it (remembered on this till), the business's menus as tabs on top. A menu
  // chosen narrows the panel's list AND the grid to that menu's categories (shared/menuFilter.ts, as the web POS).
  const catPanel = useCategoryPanel(categoryLayout);   // 8n: 'top' — CategoryBar instead of ☰, the chip and the panel
  const narrowWindow = useNarrowWindow();   // a narrow till window: the panel lies over the grid, not beside it
  const activeMenu = catPanel.prefs.menu;
  // A578 (owner, 2026-10-23: menus by time of day): a menu outside its hours leaves the top tabs, the panel, the grid,
  // the All tab and search, by this till's clock (offline too); one timer at the next change. In every mode — a
  // restaurant's Breakfast / Lunch, a shop's licensed-hours alcohol department, a petrol station's shop groups. An item
  // in no menu, or in a menu without hours, is never touched; fuel never. "Show all" (menu.edit) brings them back.
  const hours = useMenuHours(menus, categories, { cutoff: menuDayCutoff, showAll: showAllMenus && canShowAllMenus, later: laterMenus });
  hoursRef.current = hours;
  const menusNow = hours.menus, categoriesNow = hours.categories;
  const menuCats = useMemo(() => categoriesForMenu(categoriesNow, menusNow, activeMenu), [categoriesNow, menusNow, activeMenu]);
  const menuFilterScope = useMemo(() => menuScope(categoriesNow, menusNow, activeMenu), [categoriesNow, menusNow, activeMenu]);
  useEffect(() => {   // a menu change can take the chosen category away: back to All
    const keep = resolveCategory(activeCategory, menuCats);
    if (keep !== activeCategory) setActiveCategory(keep);
  }, [menuCats, activeCategory]);
  const filtered = useMemo(() => products.filter(p => {
    const matchCat    = activeCategory === 'all' || p.category_id === activeCategory;
    const matchMenu   = inMenuScope(p, gridMenuScope(menuFilterScope, search));   // A537; A566: a search looks through every menu
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    // A588: fuel is never a tile — in every mode. A petrol station sells its grades from the pumps (PumpsView) and its
    // forecourt shop (oil, water, snacks, car care…) from this grid. Before, a petrol POS's grid listed ONLY the fuel
    // grades, so the shop's items could only be scanned.
    const matchFuel   = !(p as any).is_fuel;
    // 0.6.31: a product shown only on chosen days is on the grid those days; any day, a search finds it (and sells it).
    const matchDay    = onGrid((p as any).show_days, search.trim() !== '');
    // A563: "Hide when out of stock" — a tracked item this branch is known to be out of is off the grid and out of search.
    const matchStock  = !hiddenOutOfStock(stockView.mode, stockView, p.id);
    // A578: an item whose menu is outside its hours is off the grid, the All tab and search (Show all: back).
    // A580: with Later on, a closed menu's items show (greyed, never sold) when that menu or its category is opened.
    const matchHours  = !hiddenByHours(p, hours) || laterPeek(p, hours, { menu: activeMenu, category: activeCategory, search });
    return p.status === 'active' && matchCat && matchMenu && matchSearch && matchFuel && matchDay && matchStock && matchHours;
  }), [products, activeCategory, activeMenu, menuFilterScope, search, flags.isPetrol, gridDay, stockView, hours]);
  // A472 (speed): the grid draws GRID_STEP tiles and GRID_STEP more as the cashier scrolls near its end — not 1,000
  // tiles at once. A new category or search starts again at the top. The tiles stay memoised (ProductTile). An exact
  // hit (a product's name, barcode or PLU typed in full) is the first tile, so it is on screen at once.
  const gridList = useMemo(() => exactFirst(filtered, search, (p: any) => [p.name, p.barcode, p.plu]), [filtered, search]);
  const grid = useGridWindow(gridList.length, `${activeMenu}|${activeCategory}|${search}|${flags.isPetrol}`);
  const gridTiles = useMemo(() => gridList.slice(0, grid.count), [gridList, grid.count]);
  // A470 (speed): how many of each product are on the order, counted once per cart change — each tile used to scan the
  // whole cart twice (some + filter), products × lines on every render.
  const cartCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cart) m.set(i.product.id, (m.get(i.product.id) ?? 0) + (i.measureUnit ? 1 : i.quantity));   // A577: a weight counts once
    return m;
  }, [cart]);
  // A470 (speed): the tiles get one tap handler that never changes (it calls the current handleTap through a ref), so
  // a memoised tile re-renders only when its own product or count changes — not all 1,000 on every cart tap.
  const handleTapRef = useRef(handleTap);
  handleTapRef.current = handleTap;
  const tapTile = useCallback((product: any) => handleTapRef.current(product), []);
  // A566: long press / right-click on a tile (stable, so the memoised tiles do not all redraw).
  const checkBranchesFor = useCallback((product: any) => setBranchCheck(String(product?.name ?? '')), []);
  // A566: a search that finds an item sold out or hidden HERE (A563) offers to look at the other branches.
  const outHere = useMemo(() => (mayCheckBranches
    ? outHereMatches(products, search, (p: any) => !p.is_fuel && (hiddenOutOfStock(stockView.mode, stockView, p.id) || showsSoldOut(stockView.mode, stockView, p.id)))
    : []), [mayCheckBranches, products, search, stockView]);
  // A279: which filter the grid is showing, and one Clear back to everything.
  // A537: the chosen category, else the chosen menu ("Food menu") — the chip by the search and this line both say it.
  const chosenCategoryName = activeCategory === 'all' ? null : ((c) => (c ? nameOf(c) : null))(categories.find((c: any) => c.id === activeCategory));
  const chosenMenuTab = menuTabs(menusNow, categoriesNow).find((t) => t.id === activeMenu && t.id !== ALL_MENUS);
  const chosenMenuName = chosenMenuTab ? menuBarLabel(chosenMenuTab, { other: categoryWords('other'), nameOf }) : null;   // multilingual round 2
  // A566 (owner, 2026-10-22: "if a client has larger categories eg drinks, fast foods etc they should appear the way
  // categories used to appear so that cashiers can easily pick the menu"): with menus they are big tabs across the top
  // of the grid (MenuBar) — the chip and the filter line then name only the chosen category (the bar shows the menu).
  // A tap on a menu shows its items: its category and any search start again. No menus: no bar, as before.
  const menuBar = useMemo(() => menuBarTabs(menusNow, categoriesNow), [menusNow, categoriesNow]);
  const pickMenu = (id: string) => { catPanel.setMenu(id); setActiveCategory('all'); setSearch(''); };
  const words = businessTerms(flags.mode, tw);
  // Multilingual: an order's type ("Delivery — Ali") and the void window ("2 hours 30 minutes") in the POS's language.
  const typeWords = (t: string | null | undefined, rider?: string | null) => {
    const r = String(rider ?? '').trim();
    if (t === 'delivery') return r ? w('typeDelivery', { rider: r }) : w('delivery');
    return t === 'dine_in' ? w('dineIn') : t === 'takeaway' ? w('takeaway')
      : !t || t === 'retail' ? w('retail') : t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ');
  };
  const windowWords = (min: number) => {
    const h = Math.floor(min / 60), m = min % 60;
    return [h ? w('hours', { count: h }) : '', m || !h ? w('minutes', { count: m }) : ''].filter(Boolean).join(' ');
  };   // A573: the business's word for its menus (a shop's Departments)
  const gridFilter = {
    categoryName: chosenCategoryName ?? (chosenMenuName && menuBar.length === 0 ? `${chosenMenuName} ${words.menu.toLowerCase()}` : null),
    search, count: filtered.length,
  };
  const gridFilterSummary = filterSummary(gridFilter, w);
  const clearGridFilter = () => { setActiveCategory('all'); setSearch(''); catPanel.setMenu(ALL_MENUS); };
  const clearCatChip = () => { setActiveCategory('all'); if (!chosenCategoryName) catPanel.setMenu(ALL_MENUS); };

  // ── After payment: a success screen ─────────────────────
  // 0.6.29 (owner, 2026-10-01): "should we remove this modal, we replace it with a success modal … since we are getting
  // rid of the reprint" — and no print button. The receipt prints at payment (the thermal spool); this screen says what
  // was paid and how, and moves on. It used to show the on-screen receipt with a print button.
  if (completedOrder) {
    const p = completedOrder.payment;
    const change = p.legs.reduce((sum, l) => sum + (Number(l.change_given) || 0), 0);
    const methodLabel = (m: string) => mw.name(m, m ? m[0].toUpperCase() + m.slice(1) : m);
    const fmtMoney = (n: number) => `${currency} ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const Row = ({ l, v, strong }: { l: string; v: string; strong?: boolean }) => (
      <div className={`flex justify-between text-sm ${strong ? 'text-white font-semibold' : 'text-gray-300'}`}><span>{l}</span><span className="tabular-nums" dir="ltr">{v}</span></div>
    );
    return (
      <div className="app-screen-min bg-gray-950 flex items-center justify-center px-4">
        <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-sm overflow-hidden animate-pop-in" data-testid="payment-success">
          <div className="px-6 pt-8 pb-4 text-center">
            <div className="mx-auto w-14 h-14 rounded-full bg-gray-800 border border-gray-700 flex items-center justify-center text-3xl text-white">✓</div>
            <p className="text-green-400 font-semibold text-lg mt-3">{w('paySuccess')}</p>
            <p className="text-gray-400 text-xs mt-0.5">{completedOrder.orderNumber}
              {completedOrder.orderType === 'delivery' && completedOrder.deliveryPerson ? w('dotDelivery', { rider: completedOrder.deliveryPerson }) : ''}
              {completedOrder.orderType === 'dine_in' && completedOrder.tableNumber ? w('dotTable', { table: completedOrder.tableNumber }) : ''}</p>
          </div>
          <div className="px-6 pb-4 space-y-1.5">
            <Row l={w('bill')} v={fmtMoney(p.total)} />
            {p.tipAmount > 0 && <Row l={w('tip')} v={fmtMoney(p.tipAmount)} />}
            {p.deliveryFee > 0 && <Row l={completedOrder.deliveryPerson ? w('deliveryFeeBy', { rider: completedOrder.deliveryPerson }) : w('deliveryFee')} v={fmtMoney(p.deliveryFee)} />}
            {completedOrder.deliveryFree && <Row l={completedOrder.deliveryPerson ? w('deliveryBy', { rider: completedOrder.deliveryPerson }) : w('delivery')} v={w('free')} />}
            <div className="border-t border-gray-800 my-1" />
            <Row l={w('paid')} v={fmtMoney(p.amountDue)} strong />
            {p.legs.map((l, i) => <Row key={i} l={`  ${methodLabel(l.method)}`} v={fmtMoney(Number(l.amount) || 0)} />)}
            {change > 0 && <Row l={w('change')} v={fmtMoney(change)} strong />}
            {completedOrder.loyalty && (
              <div data-testid="loyalty-after-sale">
                <div className="border-t border-gray-800 my-1" />
                <Row l={w('pointsEarned')} v={w('plusPts', { points: completedOrder.loyalty.earned.toLocaleString() })} />
                <Row l={w('newBalance')} v={w('pts', { points: completedOrder.loyalty.balance.toLocaleString() })} />
              </div>
            )}
          </div>
          {/* Only when the receipt or a ticket did not print — the cashier must know there is no paper. */}
          {printMsg && (
            <div className="px-6 pb-2">
              <p className="text-amber-400 text-xs leading-snug">⚠ {printMsg}</p>
            </div>
          )}
          <div className="px-6 pb-6">
            <button onClick={handleNewOrder} className="w-full bg-action-500 hover:bg-action-400 text-gray-950 font-bold rounded-xl py-3 text-sm transition-colors">
              {w('newOrder')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Main POS screen ────────────────────────────────────
  return (
    <div className="app-screen flex flex-col bg-gray-950">

      {/* A394: an item a stock count freezes was tapped — say why it did not go on the bill. */}
      {frozenNote && (
        <div data-testid="frozen-note" role="alert"
          className="fixed left-1/2 top-4 z-50 -translate-x-1/2 max-w-md rounded-xl border border-amber-500/40 bg-amber-950/95 px-4 py-3 text-sm text-amber-200 shadow-xl animate-slide-in-right">
          {frozenNote}
          {/* A521 (#7): a manager's PIN sells it anyway (under the refusal — no banner of its own) */}
          {frozenFor && (
            <form className="mt-2 flex items-center gap-2" data-testid="frozen-approve"
              onSubmit={(e) => { e.preventDefault(); void releaseFrozen(); }}>
              <input type="password" inputMode="numeric" autoFocus value={frozenPin} placeholder={w('managerPin')}
                onChange={(e) => setFrozenPin(e.target.value)}
                className="w-32 rounded-md border border-amber-500/40 bg-gray-900 px-2 py-1 text-sm text-white" />
              <button type="submit" className="rounded-md bg-amber-500 px-3 py-1 text-sm font-semibold text-gray-950">{w('sellIt')}</button>
              <button type="button" onClick={closeFrozen} className="text-xs text-amber-300 underline">{w('close')}</button>
            </form>
          )}
          {frozenErr && <p className="mt-1 text-xs text-red-300">{frozenErr}</p>}
        </div>
      )}

      {/* A519: this person's role lost "Sell" while signed in — the open bill can be finished, no new one started. */}
      {!canSell && (
        <div data-testid="no-sell-banner" className="bg-amber-950/80 border-b border-amber-500/40 px-4 py-2 text-sm text-amber-200">
          {cart.length > 0 || orderNumber ? w('finishBill') : ''}{w('sellRefusal')}
        </div>
      )}

      {/* A401: the shift was closed on the web — the till closed it too. */}
      {closedElsewhere && (
        <div data-testid="shift-closed-elsewhere"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg text-sm max-w-[90vw] border bg-red-950 border-red-700 text-red-100 animate-slide-in-right">
          <span>{closedElsewhere}</span>
          <button onClick={() => setClosedElsewhere(null)} className="shrink-0 px-2 py-1 rounded font-medium bg-red-700 hover:bg-red-600 text-white">{w('ok')}</button>
        </div>
      )}

      {/* A621: a customer paid the branch's Till number / Paybill — the cashier taps it on the payment screen. */}
      <Suspense fallback={null}><MpesaArrivedNotice currency={currency} /></Suspense>

      {/* A363: the manager's notice — only when something waits; red when the cloud refused a record or sales failed. */}
      {shownNotice && (
        <div
          data-testid="sync-notice"
          style={{ bottom: 'calc(0.75rem + var(--update-banner-h, 0px))' }}
          className={`fixed left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2 rounded-lg shadow-lg text-xs max-w-[90vw] border animate-slide-up ${
            shownNotice.tone === 'alert' ? 'bg-red-950 border-red-700 text-red-100' : 'bg-gray-900 border-gray-700 text-gray-200'}`}
        >
          {/* A601: the desktop-only notice is read whole (it wraps); the others stay one line */}
          <span className={shownNotice.action === 'dismiss' ? '' : 'truncate'} title={shownNotice.text}>{shownNotice.text}</span>
          <button
            onClick={runNotice}
            disabled={noticeBusy}
            className={`shrink-0 px-2 py-1 rounded font-medium ${shownNotice.tone === 'alert' ? 'bg-red-700 hover:bg-red-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-white'} disabled:opacity-50`}
          >
            {shownNotice.action === 'dismiss' ? w('ok') : noticeBusy ? w('syncing') : shownNotice.action === 'retry-failed' ? w('retry') : w('syncNow')}
          </button>
        </div>
      )}

      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-gray-800 bg-gray-900">
        <span className="text-teal-400 font-bold text-sm">
          ZapTill <span className="text-gray-500 font-normal text-[10px] align-middle">v{posApi.version}</span>
        </span>
        <span className="text-gray-200 text-sm">{business.name}</span>
        <div className="flex items-center gap-3">
          {/* A363: sync status is for managers only — a cashier's selling does not change offline. */}
          {canSeeSync && (<>
          {/* Sync indicator */}
          <button
            onClick={() => posApi.sync.trigger().then(() => {
              posApi.sync.status().then(setSyncStatus);
              if (flags.isRestaurant) {
                posApi.pos.getTables().then(tbls => {
                  // Auto-open the map the first time tables arrive (don't
                  // yank the cashier off a half-built order, though).
                  const firstArrival = tables.length === 0 && tbls.length > 0;
                  setTables(tbls);
                  if (firstArrival && cart.length === 0 && view === 'products') setView('tables');
                }).catch(() => {});
              }
            })}
            className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white transition-colors"
            title={w('syncNow')}
          >
            <span className={`w-2 h-2 rounded-full ${syncStatus.online ? 'bg-green-400' : 'bg-red-400'}`} />
            {syncStatus.pendingCount > 0 && (
              <span className="text-amber-400">{w('pending', { count: syncStatus.pendingCount })}</span>
            )}
            {syncStatus.pendingCount === 0 && syncStatus.failedCount === 0 && syncStatus.online && <span>{w('synced')}</span>}
            {!syncStatus.online && <span className="text-red-400">{w('offline')}</span>}
          </button>
          {/* Failed orders — re-arm exhausted retries (idempotent on the server) */}
          {syncStatus.failedCount > 0 && (
            <button
              onClick={async () => {
                setRetryMsg(w('retrying'));
                try {
                  const r = await posApi.sync.retryFailed();
                  const after = await posApi.sync.status();
                  setSyncStatus(after);
                  // Say what happened. Re-arming rows that fail again for the same
                  // reason leaves the count unchanged, which reads as a dead button
                  // — this is how "9 failed" sat in the header for over a week.
                  setRetryMsg(
                    after.failedCount === 0
                      ? w('allSent', { count: r.requeued })
                      : after.failedReason
                        ? w('stillFailingWhy', { reason: after.failedReason })
                        : w('stillFailing', { count: after.failedCount }),
                  );
                } catch (err: any) {
                  setRetryMsg(err?.message ?? w('retryFailed'));
                }
                setTimeout(() => setRetryMsg(''), 8000);
              }}
              className="text-xs text-red-400 hover:text-red-300 transition-colors font-medium"
              // The reason, on hover, without needing a click that changes nothing.
              title={
                syncStatus.failedReason
                  ? `${syncStatus.failedReason}${syncStatus.failedSince ? w('sinceWhen', { when: new Date(syncStatus.failedSince).toLocaleString('en-KE') }) : ''}\n\n${w('clickRetry')}`
                  : w('retryFailedOrders')
              }
            >
              ⟳ {w('failedN', { count: syncStatus.failedCount })}
            </button>
          )}
          {retryMsg && (
            <span className="text-xs text-gray-300 max-w-[22rem] truncate animate-slide-in-right" title={retryMsg}>
              {retryMsg}
            </span>
          )}
          </>)}

          {/* Shift pill — open the cash-up panel */}
          <button
            onClick={() => setShowShift(true)}
            className="flex items-center gap-1.5 text-xs transition-colors hover:opacity-80"
            title={w('shiftCashUp')}
          >
            <span className={`w-2 h-2 rounded-full ${shift ? 'bg-green-400' : 'bg-gray-600'}`} />
            <span className={shift ? 'text-green-400' : 'text-amber-400'}>
              {shift ? w('shiftOpen') : w('noShift')}
            </span>
          </button>
          {/* Held orders (tabs) — restaurant/café */}
          {flags.isRestaurant && (
            <button
              onClick={() => setShowHeld(true)}
              className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white transition-colors"
              title={w('heldOrders')}
            >
              📋 {heldOrders.length > 0 && <span className="text-amber-400 font-medium">{heldOrders.length}</span>}
              <span className={heldOrders.length > 0 ? 'text-amber-400' : ''}>{w('held')}</span>
            </button>
          )}
          {/* Order history (everyone) + void/refund (canVoid only, per row) */}
          <button
            onClick={async () => {
              setShowHistory(true);
              setLoadingHistory(true);
              try { await loadHistory(); } catch { setRecentOrders([]); }
              finally { setLoadingHistory(false); }
            }}
            className="text-xs text-gray-300 hover:text-white transition-colors"
            title={canVoid ? w('historyVoidRefund') : w('orderHistory')}
          >
            {w('history')}
          </button>
          {/* A595 D1 / A607: the customer for this sale — typed by the cashier or the customer; saved only with consent */}
          <button onClick={() => setShowNewCustomer(true)} className="text-xs text-gray-300 hover:text-white transition-colors" title={w('customerDetails')} data-testid="pos-new-customer">
            {buyer ? `👤 ${buyer.label}` : w('addCustomer')}
          </button>
          {/* Printer settings */}
          <button
            onClick={() => setShowPrinters(true)}
            className="text-xs text-gray-300 hover:text-white transition-colors"
            title={w('printerSettings')}
          >
            🖨
          </button>
          {/* Deliberately not styled like its neighbours. This is the only way
              back to the manager screen, and as plain grey text among five other
              plain grey links it was easy to miss entirely. */}
          {onOpenManager && (
            <button
              onClick={() => onOpenManager()}
              className="text-xs text-action-400 hover:text-action-300 border border-action-900 hover:border-action-700 rounded-md px-2 py-1 transition-colors"
              title={w('backToManager')}
            >
              {w('manager')}
            </button>
          )}
          {onHelp && (
            <button onClick={onHelp} data-testid="pos-help" title={w('whatToDo')}
              className="text-xs text-gray-300 hover:text-white transition-colors">
              {w('help')}
            </button>
          )}
          {/* Multilingual: English ⇄ the business's second language for THIS till (nothing without one). */}
          <LanguageToggle testId="pos-language-toggle"
            className="text-xs text-gray-300 hover:text-white border border-gray-700 hover:border-gray-500 rounded-md px-2 py-1 transition-colors" />
          <button onClick={onLogout} className="text-xs text-gray-300 hover:text-red-400 transition-colors">
            {w('signOut')}
          </button>
        </div>
      </div>

      {/* A shift nobody closed.
          A banner rather than a modal, deliberately: this must be impossible to
          miss and equally impossible for it to stop someone serving a customer.

          It stays ADVISORY on purpose, and that is not in tension with the hard
          block above: they answer different questions. This fires when a drawer
          has been open a long time but the trading day is still TODAY — mid-
          service, with a customer waiting, where stopping the till would achieve
          nothing except teaching staff to route around the control. The block
          above fires only once the DATE has rolled over, when continuing would
          post today's takings against yesterday's drawer. */}
      {/* HARD BLOCK. Unlike the stale-shift notice below, this is not advisory and
          cannot be dismissed: a till whose previous trading day was never closed
          must not sell, because those sales would post against yesterday's
          drawer — the precise harm the day close exists to prevent. Only a
          manager can clear it, from Manager → Close Day. */}
      {/* Yesterday was never closed. Manager only — A405: a manager signed in gets
          "Close day now" (Manager › Close Day); a cashier is told who can clear it.
          Red, because trading really is stopped. */}
      {needsManager && (
        <div className="bg-red-500/15 border-b border-red-500/40 px-4 py-3 flex items-center gap-3">
          <span className="text-red-400 text-base">⛔</span>
          <div className="flex-1">
            <p className="text-sm text-red-200 font-medium">{w('cannotSell')}</p>
            <p className="text-xs text-red-300/80 mt-0.5">{dayGate?.reason}</p>
          </div>
          {/* A405: a manager signed in closes the day from here; anyone else is told who can. */}
          {onOpenManager && canCloseDay ? (
            <button onClick={() => onOpenManager('dayclose')} data-testid="close-day-now"
              className="shrink-0 px-3 py-2 rounded-lg text-sm font-semibold bg-red-700 hover:bg-red-600 text-white">
              {w('closeDayNow')}
            </button>
          ) : (
            <span className="text-xs text-red-300/80 max-w-[18rem] text-end">
              {w('managerClosesHere')}
            </span>
          )}
        </div>
      )}

      {/* 24-hour grace (A104): the prior day isn't closed, but a continuous
          business keeps trading through the handover window behind this reminder.
          Amber and non-blocking — Charge still works — until the grace ends, when
          checkDayGate flips to the red manager block above. */}
      {staleGrace && !needsManager && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2 flex items-center gap-3">
          <span className="text-amber-400 text-base">⏳</span>
          <p className="flex-1 text-xs text-amber-200/90">{staleGrace}</p>
          {onOpenManager && canCloseDay
            ? <button onClick={() => onOpenManager('dayclose')} className="shrink-0 px-2 py-1 rounded text-xs font-medium bg-amber-700 hover:bg-amber-600 text-white">{w('closeDayNow')}</button>
            : <span className="text-xs text-amber-300/70 whitespace-nowrap">{w('managerClosesIt')}</span>}
        </div>
      )}

      {staleShift && (
        <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-2 flex items-center gap-3">
          <span className="text-amber-400 text-sm">⚠</span>
          <p className="text-xs text-amber-200 flex-1">
            {w('staleShift', { name: staleShift.cashier_name, hours: staleShift.hoursOpen, orders: staleShift.orders })}
            {staleShift.expectedCash != null
              ? w('staleCash', { amount: `${currency} ${staleShift.expectedCash.toLocaleString('en-KE', { minimumFractionDigits: 2 })}` })
              : null}{/* A490: the expected cash only to someone who confirms drawers (main sends null otherwise) */}
            {w('staleEnd')}
          </p>
          <button
            onClick={() => setShowShift(true)}
            className="text-xs px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white transition-colors whitespace-nowrap"
          >
            {w('closeItNow')}
          </button>
        </div>
      )}

      {/* Shift / cash-up panel */}
      {showShift && (
        <ShiftPanel
          business={business}
          canForceClose={canForceClose}
          canAddExpenseType={canAddExpenseType}
          onClose={() => setShowShift(false)}
          onShiftChange={setShift}
          onSignOut={onShiftClosed}
        />
      )}

      {/* POS body */}
      <div className="flex flex-1 overflow-hidden">

        {/* Left — Table map (restaurant home) or Products */}
        {flags.isRestaurant && view === 'tables' ? (
          <div className="flex-1 flex flex-col overflow-hidden border-r border-gray-800">
            <Suspense fallback={null}><TablesView
              tables={tables}
              heldOrders={heldOrders}
              currency={currency}
              onTableTap={handleTableTap}
              onTakeaway={handleTakeaway}
            /></Suspense>
          </div>
        ) : flags.isPetrol && view === 'pumps' ? (
          <div className="flex-1 flex flex-col overflow-hidden border-r border-gray-800">
            <ForecourtTabs view={view} onView={setView} />
            <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-gray-400">{w('loadingPumps')}</div>}>
              <PumpsView
                pumps={pumps}
                currency={currency}
                onAddFuel={addFuelLine}
                products={products}
                onSale={pumpsOnSale}
                refreshKey={String(completedOrder?.id ?? completedOrder?.order_number ?? '')}
              />
            </Suspense>
          </div>
        ) : (
        <div className="flex-1 flex flex-col overflow-hidden border-r border-gray-800">
          {flags.isPetrol && <ForecourtTabs view={view} onView={setView} />}
          <div className="px-4 pt-4 pb-3 border-b border-gray-800 flex gap-2">
            {flags.isRestaurant && (
              <button
                onClick={handleBackToTables}
                className="flex-shrink-0 bg-gray-800 border border-gray-700 hover:border-gray-600 text-gray-300 text-sm rounded-lg px-3 transition-colors"
                title={w('tableMapTitle')}
              >
                {w('backTables')}
              </button>
            )}
            {/* A537: ☰ opens the category panel; the chosen category shows by the search ("Burgers ✕"). */}
            <PanelToggle panel={catPanel} />
            <input
              type="text"
              placeholder={w('searchProducts')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full min-w-0 bg-gray-800 border border-gray-700 rounded-lg px-4 py-2 text-white placeholder-gray-400 text-sm focus:outline-none focus:border-action-500 transition-colors"
            />
            <CategoryChip label={gridFilter.categoryName} onClear={clearCatChip} panel={catPanel} />
          </div>

          {/* A566: the menus as big tabs across the top of the grid (none when the business has no menus). */}
          <MenuBar tabs={menuBar} active={activeMenu} onPick={pickMenu} label={words.menus} hints={hours.hints}
            greyed={hours.later}
            trailing={hours.anyAsleep ? (<>
              {/* A580: "Later" — anyone; the closed menus greyed, view only (gone while a manager's Show all is on) */}
              {!(showAllMenus && canShowAllMenus) && (
                <LaterButton on={laterMenus} onToggle={() => setLaterMenus((v) => !v)} label={words.menus} />
              )}
              {canShowAllMenus && (
                // A578: the manager's "Show all" — this session only; A580: amber with a key, and it says it SELLS (not Later)
                <button type="button" data-testid="menu-show-all" aria-pressed={showAllMenus} onClick={() => setShowAllMenus((v) => !v)}
                  title={w('showAllTitle', { menu: words.menu.toLowerCase() })}
                  className={`min-h-[40px] px-3 rounded-lg text-sm font-semibold whitespace-nowrap border transition-colors ${showAllMenus
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-200' : 'bg-gray-900 border-amber-500/40 text-amber-200/90 hover:text-amber-100'}`}>
                  <span aria-hidden className="me-1">🔑</span>{showAllMenus ? w('showingAll', { menus: words.menus.toLowerCase() }) : w('showAllSell', { menus: words.menus.toLowerCase() })}
                </button>
              )}
            </>) : undefined} />

          {/* 8n: the branch's 'top' layout — the categories across the top, under the menus (nothing with 'panel'). */}
          <CategoryBar panel={catPanel} categories={categoriesNow} menus={menusNow} activeMenu={activeMenu}
            activeCategory={activeCategory} onCategory={setActiveCategory} label={words.categories} />

          {/* A566: the search found an item that is out HERE — look at the other branches (inventory.view + online licence). */}
          {outHere.length > 0 && (
            <div data-testid="branch-check-offer" className="flex items-center gap-3 px-4 py-2 border-b border-gray-800 bg-amber-500/10 text-sm text-amber-100">
              <span className="flex-1 min-w-0 truncate">{outHereNote(outHere.map((p) => ({ name: nameOf(p) })), w)}</span>
              <button type="button" data-testid="branch-check-open"
                onClick={() => setBranchCheck(outHere.length === 1 ? String(outHere[0].name ?? '') : search.trim())}
                className="flex-shrink-0 min-h-[40px] px-3 rounded-lg border border-amber-400/60 text-amber-100 font-semibold hover:bg-amber-500/20 transition-colors">
                {w('checkBranches')}
              </button>
            </div>
          )}

          {gridFilterSummary && (
            <div data-testid="grid-filter" className="flex items-center justify-between gap-3 px-4 py-1.5 border-b border-gray-800 bg-gray-900/60 text-xs text-gray-300">
              <span className="truncate">{gridFilterSummary}</span>
              <button onClick={clearGridFilter}
                className="flex-shrink-0 text-gray-200 hover:text-white border border-gray-600 hover:border-gray-400 rounded-md px-2 py-0.5 transition-colors">
                {w('clearX')}
              </button>
            </div>
          )}

          {/* A537: the category panel (collapsed at start) beside — or, in a narrow window, over — the product grid. */}
          <div className="flex-1 flex min-h-0 relative">
          <CategoryPanel panel={catPanel} categories={categoriesNow} menus={menusNow} products={products}
            menusLabel={words.menus} allMenusLabel={words.allMenus}
            activeMenu={activeMenu} activeCategory={activeCategory}
            onMenu={catPanel.setMenu} onCategory={setActiveCategory} overlay={narrowWindow} menuBar={menuBar.length > 0} />
          <div ref={grid.rootRef} className="flex-1 overflow-y-auto p-4">
            {filtered.length === 0 ? (
              <div className="text-center py-20 text-gray-400 text-sm">
                {emptyGridMessage(gridFilter, w)}
                {gridFilterSummary && (
                  <div className="mt-3">
                    <button onClick={clearGridFilter}
                      className="text-gray-200 hover:text-white border border-gray-600 hover:border-gray-400 rounded-lg px-3 py-1.5 text-sm transition-colors">
                      {w('showAllProducts')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                {gridTiles.map((product: any) => (
                  <ProductTile key={product.id} product={product} cartCount={cartCounts.get(product.id) ?? 0}
                    currency={currency} onTap={tapTile} setInfoProduct={setInfoProduct}
                    soldOut={showsSoldOut(stockView.mode, stockView, product.id)}
                    later={hours.later.size > 0 && itemAsleep(product, hours) !== null}
                    onCheckBranches={mayCheckBranches ? checkBranchesFor : undefined} />
                ))}
                {grid.more && <div ref={grid.sentinelRef} data-testid="grid-more" aria-hidden className="col-span-full h-px" />}
              </div>
            )}
          </div>
          </div>
        </div>
        )}

        {/* Right — Cart */}
        <div className="w-80 flex-shrink-0 flex flex-col bg-gray-900">
          <div className="px-4 py-4 border-b border-gray-800 flex items-center justify-between">
            <h2 className="text-white font-semibold">
              {w('currentOrder')}
              {orderNumber && <span className="text-gray-300 text-xs font-normal ms-2">{orderNumber}</span>}
            </h2>
            {cart.length > 0 && <button onClick={() => void clearCart()} className="text-xs text-gray-300 hover:text-red-400 transition-colors">{w('clear')}</button>}
          </div>

          {/* Restaurant / café — order type, table, kitchen, hold */}
          {flags.isRestaurant && (
            <div className="px-4 py-3 border-b border-gray-800 space-y-2">
              {/* Order type gets the full width on its own row.
                  It previously shared one flex line with Pax and the table pill —
                  five controls in a narrow panel — which squeezed the buttons
                  until "Dine in" wrapped onto two lines and "Takeaway" and
                  "Delivery" ran together with no gap. The labels are fixed-length
                  and the panel is not, so anything sharing the row breaks them. */}
              <div className="flex rounded-lg overflow-hidden border border-gray-700">
                {([['dine_in', w('dineIn')], ['takeaway', w('takeaway')], ['delivery', w('delivery')]] as const).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => chooseOrderType(val)}
                    className={`flex-1 py-2 text-xs font-medium whitespace-nowrap transition-colors ${orderType === val ? 'bg-action-500/10 text-action-400' : 'bg-gray-800 text-gray-200 hover:text-white'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Everything that depends on the chosen type goes on its own row,
                  so adding another field later cannot break the toggle again. */}
              <div className="flex gap-2">
                {orderType === 'delivery' && (
                  <input
                    type="text"
                    value={deliveryPerson}
                    onChange={e => { setDeliveryPerson(e.target.value); setDeliveryMsg(''); }}
                    placeholder={posFeatures.delivery_fee ? w('riderRequired') : w('riderName')}
                    data-testid="rider-name"
                    className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-xs placeholder-gray-400 focus:outline-none focus:border-action-500 transition-colors"
                  />
                )}
                {/* 0.6.27: the delivery fee, paid by the customer on top of the bill ('delivery_fee' switch). */}
                {orderType === 'delivery' && posFeatures.delivery_fee && (
                  <input
                    type="number" min={0} inputMode="decimal"
                    value={deliveryFee}
                    onChange={e => { setDeliveryFee(e.target.value); setDeliveryMsg(''); }}
                    onWheel={e => (e.target as HTMLInputElement).blur()}
                    placeholder={w('deliveryFee')}
                    data-testid="delivery-fee"
                    className="w-28 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-xs placeholder-gray-400 focus:outline-none focus:border-action-500 transition-colors"
                  />
                )}
                {/* 0.6.33: free delivery — the fee is still entered (the rider is paid it); the customer pays none of it. */}
                {orderType === 'delivery' && posFeatures.delivery_fee && (freeDeliveryAllowed || autoFree) && (
                  <label className="flex items-center gap-1.5 text-xs text-gray-200 whitespace-nowrap" title={w('freeDeliveryTitle')}>
                    <input type="checkbox" className="w-3.5 h-3.5" checked={deliveryIsFree || autoFree} disabled={autoFree} data-testid="delivery-free"
                      onChange={e => setDeliveryIsFree(e.target.checked)} />
                    {autoFree && freeDeliveryOver ? w('freeDeliveryOver', { amount: freeDeliveryOver.toLocaleString() }) : w('freeDelivery')}
                  </label>
                )}
                {orderType === 'dine_in' && (
                  <input
                    type="number" min={1} max={99} inputMode="numeric"
                    value={covers}
                    onChange={e => setCovers(e.target.value)}
                    placeholder={w('pax')}
                    title={w('paxTitle')}
                    className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-xs text-center placeholder-gray-400 focus:outline-none focus:border-action-500 transition-colors"
                  />
                )}
                {orderType === 'dine_in' && (
                  tables.length > 0 ? (
                    <span className="flex-1 flex items-center justify-center bg-action-500/10 border border-action-500/40 rounded-lg text-action-400 text-xs font-semibold truncate px-2 py-1.5" title={w('pickedOnMap')}>
                      {tableNumber ? w('tableShort', { table: tableNumber }) : w('noTable')}
                    </span>
                  ) : (
                    <input
                      type="text"
                      value={tableNumber}
                      onChange={e => setTableNumber(e.target.value)}
                      placeholder={w('tableNo')}
                      className="w-20 bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-xs text-center placeholder-gray-400 focus:outline-none focus:border-action-500 transition-colors"
                    />
                  )
                )}
              </div>
              {deliveryMsg && <p className="text-amber-400 text-xs animate-fade-in" data-testid="delivery-msg">{deliveryMsg}</p>}
              <div className="flex gap-2">
                {maySend && <button
                  onClick={() => void handleSendToKitchen()}
                  disabled={unsentCount === 0 || !printerSettings.kitchenEnabled}
                  className="flex-1 bg-amber-500/10 border border-amber-500/40 hover:border-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-amber-400 text-xs font-medium rounded-lg py-2 transition-colors"
                  title={printerSettings.kitchenEnabled ? w('kitchenTicketTitle') : w('kitchenOff')}
                >
                  {w('sendKitchen')}{unsentCount > 0 ? ` (${unsentCount})` : ''}
                </button>}
                <button
                  onClick={handleHold}
                  disabled={cart.length === 0}
                  className="flex-1 bg-gray-800 border border-gray-700 hover:border-gray-600 disabled:opacity-40 disabled:cursor-not-allowed text-gray-300 text-xs font-medium rounded-lg py-2 transition-colors"
                  title={w('holdTitle')}
                >
                  {w('holdOrder')}
                </button>
              </div>
              {/* Owner, 2026-11-04: a held course goes to the kitchen when fired. */}
              {maySend && heldCourses(cart, coursesOn).length > 0 && (
                <div className="flex flex-wrap gap-2" data-testid="fire-courses">
                  {heldCourses(cart, coursesOn).map((c) => (
                    <button key={c} type="button" onClick={() => fireCourse(c)} disabled={!printerSettings.kitchenEnabled}
                      className="flex-1 bg-amber-500/10 border border-amber-500/40 hover:border-amber-400 disabled:opacity-40 text-amber-400 text-xs font-medium rounded-lg py-2 transition-colors">
                      {w('fire', { course: c })}
                    </button>
                  ))}
                </div>
              )}
              {kitchenMsg && <p className="text-xs text-gray-300 animate-fade-in">{kitchenMsg}</p>}
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
            {cart.length === 0 && lostKitchen.filter((o) => o.order_number !== orderNumber).length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2" data-testid="lost-kitchen">
                <p className="text-xs text-amber-300 font-semibold">{w('lostKitchen')}</p>
                {lostKitchen.filter((o) => o.order_number !== orderNumber).map((o) => (
                  <div key={o.order_number} className="flex items-center justify-between gap-2 text-xs text-gray-200">
                    <span className="min-w-0 truncate">
                      #{o.order_number}{o.table_number ? w('dotTable', { table: o.table_number }) : ''} · {w('itemsN', { count: o.lines.reduce((n, l) => n + l.qty, 0) })} · {currency} {o.value.toLocaleString()}
                    </span>
                    <button onClick={() => openLostKitchen(o)} className="flex-shrink-0 border border-amber-500/50 text-amber-300 hover:text-white rounded-md px-2 py-0.5">{w('open')}</button>
                  </div>
                ))}
              </div>
            )}
            {cart.length === 0 ? (
              <div className="text-center py-16 text-gray-400 text-sm">{w('emptyCart')}</div>
            ) : cart.map((item, index) => (
              // A470: keyed on the line (not its place) so only a NEW line mounts — and it arrives with a brief tint
              // (animate-line-in) the cashier's eye catches; a line already there is left alone.
              <div key={item.lineId ?? index} data-testid="cart-line" className="space-y-1 -mx-2 px-2 rounded-lg animate-line-in">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm truncate">
                      {nameOf(item.product)}
                      {flags.isRestaurant && sentQtyOf(item) > 0 && (
                        <span className="ms-1.5 text-[10px] text-amber-500/80" title={w('alreadySent')}>
                          🍳{sentQtyOf(item) < item.quantity ? w('nSent', { count: sentQtyOf(item) }) : ''}
                        </span>
                      )}
                    </p>
                    <p className="text-gray-300 text-xs">
                      {item.isFuel
                        ? `${currency} ${item.unitPrice.toLocaleString()}/L`
                        : item.measureUnit
                          ? `${currency} ${item.unitPrice.toLocaleString()}/kg`   /* A577 */
                          : w('each', { price: `${currency} ${item.unitPrice.toLocaleString()}` })}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {item.isFuel ? (
                      <span className="text-white text-sm tabular-nums">{item.quantity.toFixed(2)} L</span>
                    ) : item.measureUnit ? (
                      <span className="text-white text-sm tabular-nums" data-testid="weighed-qty">{formatWeight(item.quantity, item.measureUnit)}</span>
                    ) : (
                      <>
                        <button onClick={() => updateQty(index, -1)} className="w-6 h-6 bg-gray-800 hover:bg-gray-700 text-white rounded-md text-sm flex items-center justify-center transition-colors">−</button>
                        <span key={item.quantity} className="text-white text-sm w-5 text-center animate-bump">{item.quantity}</span>
                        <button onClick={() => updateQty(index, 1)} className="w-6 h-6 bg-gray-800 hover:bg-gray-700 text-white rounded-md text-sm flex items-center justify-center transition-colors">+</button>
                      </>
                    )}
                    <button onClick={() => removeItem(index)} className="w-6 h-6 text-gray-400 hover:text-red-400 flex items-center justify-center transition-colors">✕</button>
                  </div>
                </div>
                {/* Sizes and add-ons as chips (@zaptill/ui LineChips — the same piece on the web POS, 2026-11-04) */}
                <LineChips variants={item.selectedVariants} addOns={item.selectedModifiers} look={LINE_CHIPS_LOOK} />
                {/* A367: the line's note, and the button that edits it. */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1" data-testid="line-note">
                    {noteLines(item.notes).map((l, k) => (
                      <p key={k} className="text-xs text-amber-300 break-words">{l}</p>
                    ))}
                  </div>
                  {!item.isFuel && sentQtyOf(item) === 0 && (
                    <button onClick={() => setNoteFor(index)} data-testid="line-note-btn"
                            className="text-xs text-gray-400 hover:text-gray-200 border border-gray-700 hover:border-gray-500 rounded-md px-2 py-0.5 flex-shrink-0">
                      {item.notes ? w('editNote') : w('addNote')}
                    </button>
                  )}
                </div>
                {/* Owner, 2026-11-04 (restaurants, online licence): the line's course while some of it is still to send. */}
                {coursesOn && maySend && !item.isFuel && unsentQtyOf(item) > 0 && (
                  <div className="flex items-center gap-2" data-testid="line-course">
                    <select value={item.course ?? ''} onChange={(e) => setLineCourse(index, e.target.value)} aria-label={w('course')}
                      className="bg-gray-800 border border-gray-700 rounded-md text-xs text-gray-200 px-1.5 py-0.5">
                      <option value="">{w('noCourse')}</option>
                      {COURSES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    {item.course && (
                      <button type="button" onClick={() => toggleLineHold(index)} data-testid="line-hold"
                        className={`text-xs rounded-md border px-2 py-0.5 ${item.fire_status === 'held'
                          ? 'border-amber-500/40 text-amber-400' : 'border-action-500/40 text-action-400'}`}>
                        {item.fire_status === 'held' ? w('heldCourse') : w('firesNow')}
                      </button>
                    )}
                  </div>
                )}
                <p className="text-end text-sm text-gray-200 font-medium">{currency} {item.lineTotal.toLocaleString()}</p>
              </div>
            ))}
          </div>

          <div className="px-4 py-4 border-t border-gray-800 space-y-2">
            {/* A367: the note on the whole order. */}
            {cart.length > 0 && (
              <button onClick={() => setNoteFor('order')} data-testid="order-note-btn"
                      className="w-full text-start text-xs rounded-lg border border-dashed border-gray-700 hover:border-gray-500 px-3 py-2">
                {orderNote.trim()
                  ? <span className="text-amber-300 whitespace-pre-line">{w('orderNote', { note: orderNote.trim() })}</span>
                  : <span className="text-gray-400">{w('addOrderNote')}</span>}
              </button>
            )}
            <div className="flex justify-between text-sm text-gray-200">
              <span>{vatRate > 0 ? w('subtotalVat') : w('subtotal')}</span><span>{currency} {subtotal.toLocaleString()}</span>
            </div>
            {ctlRate > 0 && (
              <div className="flex justify-between text-sm text-gray-300">
                <span>{w('ctl', { rate: ctlRate })}</span><span>{currency} {ctlAmount.toFixed(2)}</span>
              </div>
            )}
            {vatRate > 0 && (
              <div className="flex justify-between text-sm text-gray-300">
                <span>{w('vat', { rate: vatRate })}</span><span>{currency} {vatAmount.toFixed(2)}</span>
              </div>
            )}
            {/* A445: each offer on this cart, by name. */}
            {offerResult.applied.map((o) => (
              <div key={o.offer_id} data-testid="cart-offer" className="flex justify-between text-sm text-amber-300">
                <span>{w('offer', { name: o.name })}</span><span>−{currency} {o.amount.toLocaleString()}</span>
              </div>
            ))}
            <div className="flex justify-between text-white font-bold text-lg pt-1 border-t border-gray-800">
              <span>{w('total')}</span><span>{currency} {toPay.toLocaleString()}</span>
            </div>
            <button
              onClick={() => openPayment(false)}
              // Stopped here as well as in the main process. assertCanSell is the
              // real enforcement, but letting a cashier ring a full basket and
              // then fail at payment wastes their time and the customer's.
              disabled={cart.length === 0 || blocked}
              className="w-full bg-action-500 hover:bg-action-400 disabled:opacity-40 disabled:cursor-not-allowed text-gray-950 font-bold rounded-xl py-3 transition-colors mt-1"
            >
              {w('charge', { amount: `${currency} ${toPay.toLocaleString()}` })}
            </button>
            {/* 2026-11-04 (one design for both POS, as the web POS): a restaurant's bill split between the guests — the
                payment screen opens on "Split the bill" (evenly or by item). */}
            {/* Owner, 2026-11-04: Print bill (before payment) — made a CORE restaurant feature 2026-12-04, no online licence
                needed (the web POS shows it unconditionally too). Transfer (a dine-in order to another table) stays online-
                licence. One row, so a small screen keeps one line of extra buttons. */}
            {flags.isRestaurant && cart.length > 0 && (
              <div className="flex gap-2">
                <button type="button" onClick={() => openPayment(true)} disabled={blocked} data-testid="cart-split-bill"
                  className="flex-1 border border-gray-700 hover:border-gray-600 disabled:opacity-40 text-gray-300 text-sm font-medium rounded-xl py-2 transition-colors">
                  {w('splitBill')}
                </button>
                <button type="button" onClick={() => void printBill()} data-testid="cart-print-bill"
                  className="flex-1 border border-gray-700 hover:border-gray-600 text-gray-300 text-sm font-medium rounded-xl py-2 transition-colors">
                  {w('printBill')}
                </button>
                {onlineLicence && orderType === 'dine_in' && tableNumber && (
                  <button type="button" onClick={() => setShowTransfer(true)} data-testid="cart-transfer"
                    className="flex-1 border border-gray-700 hover:border-gray-600 text-gray-300 text-sm font-medium rounded-xl py-2 transition-colors">
                    {w('transfer')}
                  </button>
                )}
              </div>
            )}
            {billMsg && <p className="text-xs text-gray-300" data-testid="bill-msg">{billMsg}</p>}
          </div>
        </div>
      </div>

      {showTransfer && (
        <Suspense fallback={null}><TransferTableModal tables={tables} heldOrders={heldOrders} current={tableNumber}
          onClose={() => setShowTransfer(false)}
          onPick={(t) => { setShowTransfer(false); void moveTable(t.name); }} /></Suspense>
      )}

      {/* 0.6.28: sent items come back only as a recorded kitchen void. */}
      {kitchenVoid && orderNumber && (
        <Suspense fallback={null}><KitchenVoidModal
          orderNumber={orderNumber}
          orderType={flags.isRestaurant ? orderType : 'retail'}
          tableNumber={orderType === 'dine_in' ? tableNumber : undefined}
          lines={kitchenVoid.lines}
          needsManager={posFeatures.kitchen_void_approval}
          currency={currency}
          title={kitchenVoid.title}
          onClose={() => setKitchenVoid(null)}
          onDone={(r) => {
            kitchenVoid.apply();
            setKitchenVoid(null);
            setKitchenMsg(w('voided', { amount: `${currency} ${r.total.toLocaleString()}` }) + (r.approvedBy ? w('approvedBy', { name: r.approvedBy }) : '') + '. ' +
              (r.skipped.length ? w('voidSkipped', { stations: r.skipped.join(', ') }) : w('voidPrinted')));
            refreshLostKitchen();
          }}
        /></Suspense>
      )}

      {/* A577: the weight of an item sold by weight */}
      {weighFor && (
        <Suspense fallback={null}><WeightModal product={weighFor} pricePerKg={effectivePrice(weighFor)} currency={currency}
          onConfirm={(line) => { const p = weighFor; setWeighFor(null); addWeighed(p, line); }}
          onClose={() => setWeighFor(null)} /></Suspense>
      )}

      {/* A367: the note editor — one line, or the whole order */}
      {noteFor !== null && (noteFor === 'order' || cart[noteFor]) && (
        <Suspense fallback={null}><NoteModal
          kind={noteFor === 'order' ? 'order' : 'item'}
          food={words.food}
          title={noteFor === 'order' ? w('wholeOrder') : `${nameOf(cart[noteFor].product)} ×${cart[noteFor].quantity}`}
          initial={noteFor === 'order' ? orderNote : cart[noteFor].notes}
          picks={notePicks}
          onSave={(note) => {
            if (noteFor === 'order') setOrderNote(note ?? ''); else setLineNote(noteFor, note);
            setNoteFor(null);
          }}
          onClose={() => setNoteFor(null)}
        /></Suspense>
      )}

      {/* Variant modal */}
      {variantProduct && (
        <VariantModal
          product={variantProduct}
          currency={currency}
          onConfirm={(variants, modifiers, unitPrice, lineTotal) =>
            addConfigured(variantProduct, variants, modifiers, unitPrice, lineTotal)
          }
          onClose={() => setVariantProduct(null)}
        />
      )}

      {/* Payment modal */}
      {showPayment && (
        <PaymentModal
          subtotal={subtotal}
          vatRate={vatRate}
          ctlRate={ctlRate}
          maxDiscountPct={maxDiscountPct ?? undefined}
          allowDiscount={canDiscount}
          currency={currency}
          placing={placing}
          error={payError}
          customMethods={customMethods}
          enabledMethods={enabledMethods}
          platformCart={platformCart}   // A619: a delivery platform's prices when it is the method
          deliveryFee={feeDue}
          rider={orderType === 'delivery' ? deliveryPerson.trim() || null : null}
          offers={offerResult.applied}
          onAccount={onAccount}
          onConfirm={handleCharge}
          onClose={() => { setShowPayment(false); setPayError(''); }}
          onDisplay={setPayView}
          stkPhone={buyer?.stkPhone} stkMasked={buyer?.masked}
          lines={cart.map((i) => ({ name: nameOf(i.product), qty: i.quantity, amount: i.lineTotal }))}   // 2026-11-04: split by item
          startSplit={payStartsSplit}
          rooms={posFeatures.rooms && onlineLicence}   // owner 2026-11-04: Room charge with the Rooms switch and the online licence
        />
      )}

      {showNewCustomer && (
        <Suspense fallback={null}><SaleCustomer canSave={canAddCustomer} total={toPay} currency={currency} value={buyer}
          onDone={(b) => { setBuyer(b); setShowNewCustomer(false); }} onClose={() => setShowNewCustomer(false)} /></Suspense>
      )}

      {/* Printer settings */}
      {showPrinters && (
        <Suspense fallback={null}><PrinterSettingsModal
          isRestaurant={flags.isRestaurant}
          canEdit={canManagePrinters}
          onClose={() => setShowPrinters(false)}
        /></Suspense>
      )}

      {/* No drawer open, and nothing a manager needs to clear first.
          Blocking rather than a banner: Pay is disabled anyway and there is
          nothing else on this screen worth doing, so a banner would only ask the
          cashier to notice a message and go and find a button.
          Suppressed while needsManager, so we never ask for a counted float that
          cannot be used until yesterday's day is closed. */}
      {/* A421: never over the shift panel — a closed shift there ends in sign-out, not "Opening float". */}
      {needsShift && !needsManager && !showShift && (
        <OpenDrawerModal
          cashierName={cashierName ?? undefined}
          currency={currency}
          onLogout={onLogout}
          onOpened={() => {
            // Refresh both: the shift pill in the top bar, and the gate that is
            // rendering this modal — otherwise it stays up until the next poll.
            posApi.shift.current().then(setShift).catch(() => setShift(null));
            posApi.day.gate().then(setDayGate).catch(() => {});
          }}
        />
      )}

      {/* Held orders */}
      {showHeld && (
        <HeldOrdersModal
          orders={heldOrders}
          currency={currency}
          cartHasItems={cart.length > 0}
          onRecall={handleRecall}
          onDelete={handleDeleteHeld}
          onClose={() => setShowHeld(false)}
        />
      )}

      {/* A428: an item's description, to explain it to a customer — adds nothing until "Add to order". */}
      {infoProduct && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 animate-fade-in" data-testid="product-info-card"
          onClick={e => e.target === e.currentTarget && setInfoProduct(null)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md shadow-2xl animate-pop-in">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-800">
              <div className="min-w-0">
                <h2 className="text-white font-semibold">{nameOf(infoProduct)}</h2>
                <p className="text-white text-sm font-semibold mt-0.5 tabular-nums">
                  {infoProduct.has_variants ? w('from') : ''}{currency} {Number(effectivePrice(infoProduct)).toLocaleString()}
                  {infoProduct.categories?.name && <span className="text-gray-400 font-normal"> · {nameOf(infoProduct.categories)}</span>}
                </p>
              </div>
              <button onClick={() => setInfoProduct(null)} className="text-gray-300 hover:text-white text-lg">✕</button>
            </div>
            <div className="px-5 py-4 max-h-[50vh] overflow-y-auto">
              <p className="text-gray-200 text-sm whitespace-pre-line leading-relaxed">{infoProduct.description}</p>
              {(infoProduct.has_variants || infoProduct.has_modifiers) && (
                <p className="text-gray-400 text-xs mt-3">{w('hasChoices')}</p>
              )}
            </div>
            <div className="flex gap-3 px-5 pb-5">
              <button onClick={() => setInfoProduct(null)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-xl py-2.5 text-sm font-medium">{w('close')}</button>
              <button onClick={() => { const p = infoProduct; setInfoProduct(null); handleTap(p); }}
                className="flex-1 bg-action-500 hover:bg-action-400 text-gray-950 font-bold rounded-xl py-2.5 text-sm">{w('addToOrder')}</button>
            </div>
          </div>
        </div>
      )}

      {/* A566: another branch's stock of an item — A564's lookup, read only (a manager asks under Manager › Stock). */}
      {branchCheck !== null && mayCheckBranches && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 animate-fade-in" data-testid="branch-check"
          onClick={e => e.target === e.currentTarget && setBranchCheck(null)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-lg shadow-2xl animate-pop-in">
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-gray-800">
              <div className="min-w-0">
                <h2 className="text-white font-semibold">{w('checkBranches')}</h2>
                <p className="text-gray-300 text-sm mt-0.5">{w('branchHolds')}</p>
              </div>
              <button onClick={() => setBranchCheck(null)} aria-label={w('close')} className="min-w-[40px] min-h-[40px] text-gray-300 hover:text-white text-lg">✕</button>
            </div>
            <div className="px-5 py-4 max-h-[60vh] overflow-y-auto">
              <Suspense fallback={<p className="text-gray-400 text-sm">{w('loading')}</p>}><FindInBranches key={branchCheck} initial={branchCheck} autoSearch /></Suspense>
              <p className="text-gray-400 text-xs mt-3">{w('askBranch')}</p>
            </div>
          </div>
        </div>
      )}

      {/* ── Order History + Void panel ────────────────────────────── */}
      {showHistory && (
        <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-40 p-4 animate-fade-in"
          onClick={e => e.target === e.currentTarget && setShowHistory(false)}>
          <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-4xl max-h-[80vh] flex flex-col shadow-2xl animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800 flex-shrink-0">
              <div>
                <h2 className="text-white font-semibold">{w('orderHistory')}</h2>
                <p className="text-gray-300 text-xs mt-0.5">{canVoid ? w('historyCanVoid', { window: windowWords(voidWindowMin) }) : historyOwnOnly ? w('yourSalesToday') : w('todayOnThisPos')}</p>
                {reprintNote && <p className="text-emerald-400 text-xs mt-1">{reprintNote}</p>}
              </div>
              <button onClick={() => { setReprintNote(''); setShowHistory(false); }}
                className="text-gray-300 hover:text-white transition-colors text-lg">✕</button>
            </div>

            {/* 0.6.27: narrow by payment method or order type, and order the list by either. */}
            {recentOrders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 border-b border-gray-800 text-xs" data-testid="history-filters">
                <select value={historyMethod} onChange={e => setHistoryMethod(e.target.value)} data-testid="history-method"
                  className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-gray-200">
                  <option value="">{w('allPayments')}</option>
                  {historyChoices(recentOrders).methods.map(m => <option key={m} value={m}>{mw.name(m, m.replace(/_/g, ' '))}</option>)}
                </select>
                <select value={historyType} onChange={e => setHistoryType(e.target.value)} data-testid="history-type"
                  className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-gray-200">
                  <option value="">{w('allTypes')}</option>
                  {historyChoices(recentOrders).types.map(t => <option key={t} value={t}>{typeWords(t)}</option>)}
                </select>
                {/* A438: managers — by who rang the sale up, alone or with the payment filter. */}
                {historyManager && (
                  <select value={historyCashier} onChange={e => setHistoryCashier(e.target.value)} data-testid="history-cashier"
                    className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-gray-200">
                    <option value="">{w('allCashiers')}</option>
                    {historyChoices(recentOrders).cashiers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
                {historyManager && (
                  <button type="button" onClick={() => setShowByCashier(v => !v)} data-testid="history-by-cashier-toggle"
                    className={`rounded-lg px-2.5 py-1.5 border ${showByCashier ? 'bg-gray-200 text-gray-900 border-gray-200' : 'bg-gray-800 text-gray-200 border-gray-700 hover:border-gray-500'}`}>
                    {w('byCashier')}
                  </button>
                )}
                <span className="text-gray-400 ms-auto">{w('orderBy')}</span>
                <select value={historySort} onChange={e => setHistorySort(e.target.value as HistorySort)} data-testid="history-sort"
                  className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-gray-200">
                  <option value="time">{w('time')}</option>
                  <option value="method">{w('payMethod')}</option>
                  <option value="type">{w('type')}</option>
                  {historyManager && <option value="cashier">{w('cashier')}</option>}
                </select>
              </div>
            )}
            {/* A418: the total of what the filters show (sorting never changes it). */}
            {historyShowTotal && recentOrders.length > 0 && (() => {
              const t = historyTotal(historyView(recentOrders, { method: historyMethod, type: historyType, cashier: historyManager ? historyCashier : '', sort: historySort }));
              return (
                <div className="flex items-center justify-between px-5 py-2 border-b border-gray-800 text-sm bg-gray-800/40" data-testid="history-total">
                  <span className="text-gray-300">{w('ordersN', { count: t.orders })}{historyMethod || historyType || (historyManager && historyCashier) ? w('filtered') : ''}</span>
                  <span className="text-white font-semibold tabular-nums">
                    {w('sales', { amount: `${currency} ${t.sales.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` })}
                  </span>
                </div>
              );
            })()}

            {/* A438: each cashier's sales in what the payment and type filters show, by payment method. A tap filters to them. */}
            {historyManager && showByCashier && recentOrders.length > 0 && (
              <div className="px-5 py-3 border-b border-gray-800 bg-gray-800/30 max-h-[35vh] overflow-y-auto" data-testid="history-by-cashier">
                <div className="grid gap-2 sm:grid-cols-2">
                  {historyByCashier(historyView(recentOrders, { method: historyMethod, type: historyType })).map(c => (
                    <button key={c.id} type="button" onClick={() => setHistoryCashier(historyCashier === c.id ? '' : c.id)}
                      className={`text-start rounded-xl border px-3 py-2.5 ${historyCashier === c.id ? 'border-gray-200 bg-gray-800' : 'border-gray-700 bg-gray-900 hover:border-gray-500'}`}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-white text-sm font-semibold truncate">{c.name}</span>
                        <span className="text-white text-sm font-semibold tabular-nums whitespace-nowrap">
                          {currency} {c.sales.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-400 mt-0.5">{w('ordersN', { count: c.orders })}</div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                        {c.methods.map(m => (
                          <span key={m.method} className="text-[11px] text-gray-300 capitalize whitespace-nowrap">
                            <MethodDot method={m.method} />{mw.name(m.method, m.method.replace(/_/g, ' '))} <span className="tabular-nums text-gray-200">{m.amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto">
              {loadingHistory ? (
                <div className="flex items-center justify-center py-12 text-gray-300 text-sm">{w('loading')}</div>
              ) : recentOrders.length === 0 ? (
                <div className="py-12 text-center text-gray-300 text-sm">{w('noOrders')}</div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-gray-900">
                    <tr className="border-b border-gray-800">
                      {[w('orderNo'), w('time'), ...(historyManager ? [w('cashier')] : []), w('type'), w('payment'), w('total'), w('status'), ''].map(h => (
                        <th key={h} className="px-4 py-3 text-start text-xs font-medium text-gray-300">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/50">
                    {historyView(recentOrders, { method: historyMethod, type: historyType, cashier: historyManager ? historyCashier : '', sort: historySort }).map(o => {
                      const method   = orderMethod(o);
                      const ageMin   = ageMinutes(o);
                      // A355: "Void / Refund" inside the void window, "Refund" after it (it used to vanish at 30 min).
                      const reverse  = reverseActionFor(o, reverseRights, Date.now(), voidWindowMin);   // A490
                      const fmtMoney = (n: number) =>
                        `${currency} ${Number(n).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      return (
                        <tr key={o.id} data-testid="history-row" onClick={() => setDetailId(o.id)} title={w('seeItems')}
                          className="hover:bg-gray-800/30 transition-colors cursor-pointer">
                          <td className="px-4 py-2.5 font-mono text-xs text-gray-300">
                            {o.order_number}
                            {o.origin === 'web' && (
                              <span data-testid="web-sale" className="ms-1.5 font-sans text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400"
                                title={w('webTitle')}>{w('web')}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-gray-400 text-xs whitespace-nowrap">
                            {ageMin < 60 ? w('minutesAgo', { count: ageMin }) : w('hoursAgo', { count: Math.floor(ageMin / 60) })}
                          </td>
                          {historyManager && (
                            <td className="px-4 py-2.5 text-gray-300 text-xs whitespace-nowrap" data-testid="history-cashier-cell">{orderCashierName(o)}</td>
                          )}
                          <td className="px-4 py-2.5 text-gray-300 capitalize text-xs">
                            {typeWords(o.order_type, o.delivery_person)}
                          </td>
                          <td className="px-4 py-2.5 text-gray-300 capitalize text-xs">
                            <MethodDot method={method} />{mw.name(method, method.replace(/_/g, ' '))}
                          </td>
                          {/* 0.6.29 (owner, D2): what the customer PAID — the bill plus any tip and delivery fee (the M-Pesa
                              received). The bill alone hid the fee: "where is the 400 accounted". */}
                          <td className="px-4 py-2.5 font-semibold text-white tabular-nums" data-testid="history-paid">
                            {/* 0.6.37 (A387): a cashier sees only the allowed part of a split sale — that amount, never the bill. */}
                            {o.history_partial ? fmtMoney(Number(o.history_shown_total ?? 0))
                              : fmtMoney(Number(o.total) + Number(o.tip_amount ?? 0) + customerDeliveryFee(o.delivery_fee, o.delivery_free))}
                            {o.history_partial && (
                              <span data-testid="history-partial" className="block text-[10px] font-normal text-gray-400">{w('splitPart')}</span>
                            )}
                            {!o.history_partial && Number(o.delivery_fee ?? 0) > 0 && (o.delivery_free
                              ? <span className="block text-[10px] font-normal text-gray-400">{w('freeDeliveryPaid', { amount: fmtMoney(Number(o.delivery_fee)) })}</span>
                              : <span className="block text-[10px] font-normal text-gray-400">{w('inclDelivery', { amount: fmtMoney(Number(o.delivery_fee)) })}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                              o.status === 'completed' ? 'bg-green-500/15 text-green-400' :
                              o.status === 'voided'    ? 'bg-red-500/15 text-red-400' :
                                                         'bg-gray-700 text-gray-400'
                            }`}>{o.status === 'completed' ? w('completed') : o.status === 'voided' ? w('voidedStatus') : o.status}</span>
                            {isRefunded(o) && (
                              <span data-testid="refunded" className="ms-1.5 text-xs px-2 py-0.5 rounded-full font-medium bg-amber-500/15 text-amber-400">{w('refunded')}</span>
                            )}
                            {o.sync_status === 'pending' && (
                              <span className="ms-1.5 text-[10px] text-amber-400" title={w('notSynced')}>●</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2 justify-end">
                              {o.status === 'completed' && historyCanReprint && (
                                <button
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const r = await window.swiftpos.escpos.reprintReceiptForOrder(o.id);
                                    setReprintNote(r.ok ? w('reprintSent', { number: o.order_number }) : (sayText(r.error) || w('cantReprint')));
                                  }}
                                  className="text-xs text-gray-300 hover:text-white border border-gray-600 hover:border-gray-400 rounded-lg px-2.5 py-1 transition-colors"
                                  title={w('reprintTitle')}
                                >
                                  {w('reprint')}
                                </button>
                              )}
                              {reverse && (
                                <button
                                  onClick={(e) => { e.stopPropagation(); setVoidTarget(o); setShowHistory(false); }}
                                  className="text-xs text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-500/60 rounded-lg px-2.5 py-1 transition-colors whitespace-nowrap"
                                >
                                  {reverse.label === 'Void / Refund' ? w('voidRefund') : reverse.label === 'Void' ? w('void') : w('refund')}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* A444: one order's items, payments, Reprint and Void / Refund. */}
      {detailId && (
        <Suspense fallback={null}>
          <OrderDetailPanel
            orderId={detailId}
            currency={currency}
            rights={reverseRights}
            windowMin={voidWindowMin}
            onClose={() => setDetailId(null)}
            onChanged={() => { loadHistory().catch(() => {}); }}
          />
        </Suspense>
      )}

      {/* ── Void confirmation modal ────────────────────────────────── */}
      {voidTarget && (
        <Suspense fallback={null}><VoidModal
          order={voidTarget}
          currency={currency}
          windowMin={voidWindowMin}
          rights={reverseRights}
          onSuccess={() => {
            setVoidTarget(null);
            // Refresh local order list so the voided status shows immediately
            loadHistory().catch(() => {});
          }}
          onClose={() => setVoidTarget(null)}
        /></Suspense>
      )}
    </div>
  );
}
