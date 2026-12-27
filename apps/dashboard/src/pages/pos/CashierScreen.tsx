import { useEffect, useState, useCallback, useRef, useMemo, lazy, Suspense } from 'react';
import { useCustomerScreenPublisher, openCustomerScreenWindow } from '../../lib/customerScreenChannel';   // A606
import { applyOffers, type AppliedOffer } from '@zaptill/core/offers';   // A445
import { platformQuote, platformRecord } from '@zaptill/core/platformPrices';   // A619
import { POSLoadingSkeleton } from './cashier/POSSkeletons';
import { usePOSData }         from './cashier/usePOSData';
import { useCart }            from './cashier/useCart';
import { resolveRoute } from '../../lib/posRouting';
import { useNavigate } from 'react-router-dom';
import { usePOSAuth } from '../../context/POSAuthContext';
import type { BusinessMode } from '../../context/POSAuthContext';
import { useBusiness } from '../../context/BusinessContext';
import { api } from '../../lib/api';
import { cartSubtotal, extractTaxes, generateOrderNumber } from '../../lib/cart';
import type { CartItem } from '../../lib/cart';
import type { Product, Category, VariantGroup, VariantOption, SelectedVariant, OrderType } from '../../types';
import PaymentModal, { type PlatformCart } from './PaymentModal';
// A607: the customer's details for this sale — typed by the cashier, by the customer here or on the customer screen.
const SaleCustomerPanel = lazy(() => import('./SaleCustomerPanel'));
import type { DiscountState, LoyaltyState } from './cashier/types';
import ZReportModal from './ZReportModal';
import ShiftModal from './ShiftModal';
import type { Shift, ShiftModalMode } from './ShiftModal';
import { setCoveredTerminal, loadTills, loadWebTill, ownOpenDrawer, mayEnterSilently, markJoined, currentShiftPath, ownTerminal } from '../../lib/posTerminal';
import PrinterSettingsModal from './PrinterSettingsModal';
import { usePrinterSettings } from '../../hooks/usePrinterSettings';
import { type BranchPrinter } from '../../lib/printKOT';
import { printRoutedStations } from '../../lib/printRouted';
import POSDrawer from './POSDrawer';
import NoteModal from './NoteModal';
import { noteLines } from '@zaptill/core/orderNotes';
import MinimartPOS from './MinimartPOS';
import CategoryPanel, { useCategoryPanel, PanelToggle, CategoryChip, MenuBar, LaterButton, CategoryBar } from './cashier/CategoryPanel';   // A537; A566; A580; 8n
import { shopPosHost, branchTabsHost, type BranchTab } from '../../lib/shopPos';   // Till stage 1 + 3b (shared tables)
import { tableOccupied as tabOccupied, heldBy as tabHeldBy, tapAction as tabTapAction, claimAction as tabClaimAction, editLost as tabEditLost, takeOverAction as tabTakeOverAction } from './branchTabsUx';
import { ALL_MENUS, categoriesForMenu, gridMenuScope, inMenuScope, menuBarTabs, menuScope, menuTabs, resolveCategory, menuBarLabel } from '@zaptill/core/menuFilter';   // A537
import { deliveryProblem, cleanDeliveryFee, autoFreeDelivery } from '@zaptill/core/delivery';
import KitchenVoidModal, { type KitchenVoidLine } from './KitchenVoidModal';
import { maySendBeforePay, voidReasonLabel } from '@zaptill/core/kitchenLines';
import { maySignedInConfirm } from '@zaptill/core/shiftConfirm';
import { mayRecordMoneyMovement } from '@zaptill/core/posFeatures';   // A453
import { LanguageToggle, useItemName, useWords } from '@zaptill/ui/i18n';   // multilingual
import { useMethodWords } from '@zaptill/ui/methodWords';
import { SALE_WORDS } from '@zaptill/core/words/sale';
import { WEB_SALE_WORDS } from '@zaptill/core/words/saleWeb';   // the web POS's own words (multilingual)   // multilingual (phase 2b): the sale screen's words — the desktop's too
import type { Say } from '@zaptill/core/words/define';
import { TERMS_WORDS } from '@zaptill/core/words/terms';
import { CATEGORY_WORDS } from '@zaptill/core/words/categories';   // multilingual round 2: "Other" for the categories in no menu
import { PAY_WORDS } from '@zaptill/core/words/payment';
import { onGrid } from '@zaptill/core/productDays';
import { exactFirst } from '@zaptill/core/paginate';   // A472
import { useGridWindow } from '../../hooks/useGridWindow';   // A472
import { useStockCountFreeze, frozenMessage } from '../../lib/useStockCountFreeze';   // A394
import { useStockView } from '../../lib/useStockView';   // A563
import { showsSoldOut, hiddenOutOfStock, stockRefusals } from '@zaptill/core/stockGate';   // A563
import { useToast } from '../../hooks/useToast';
import { useBackDismiss } from '../../hooks/useBackDismiss';   // Android hardware back closes the topmost overlay
import { businessTerms, foodAreas } from '@zaptill/core/businessTerms';   // A573
import { COURSES } from '@zaptill/core/courses';   // owner 2026-11-04: the courses, one list with the desktop POS
import { hiddenByHours, hoursRefusal, itemAsleep, laterPeek, type MenuHoursView, type PosHoursWords } from '@zaptill/core/menuHours';   // A578: menus by time of day; A580: Later
import { useMenuHours } from '../../lib/useMenuHours';   // A578
import { getWebDayCutoff } from '../../lib/webDayCutoff';   // A578: hours past midnight belong to the night before
import Toast from '../../components/Toast';
import WeightModal from './WeightModal';   // A577: items sold by weight
import { FuelStrip, tanksData, KEYPAD_LOOK, GAUGE_LOOK, DISPENSER_LOOK, type PumpTank } from './cashier/Forecourt';   // A588; 2026-11-04
import { gradeColour, gradeGauge, pumpState } from '@zaptill/core/forecourt';
// Owner, 2026-11-04 ("6 yes"): the desktop's dispensers, gauges and fuel keypad, built once in @zaptill/ui.
import FuelKeypad from '@zaptill/ui/FuelKeypad';
import { GradeGauge, Dispenser } from '@zaptill/ui/Pumps';
import { parseScaleBarcode, findScaleProduct, scaleLine, isSoldByWeight, formatWeight } from '@zaptill/core/scaleBarcode';   // A577
import LineChips, { type LineChipsLook } from '@zaptill/ui/LineChips';   // 2026-11-04: a line's sizes and add-ons
import TileBadges, { type TileBadgesLook } from '@zaptill/ui/TileBadges';   // 2026-11-04: Later / Sold out / Options

// ── Types ─────────────────────────────────────────────────────────────────────

interface Table {
  id: string;
  name: string;
  capacity: number;
  sort_order: number;
  slot_type?: 'dining' | 'parking_bay';
  pos_x?: number;
  pos_y?: number;
  zone?: string;
  shape?: 'rect' | 'circle';
}

// Floor plan constants
const FLOOR_W = 800;
const FLOOR_H = 520;
const TABLE_W = 220;  // large floor tiles
const TABLE_H = 180;
const ZONE_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  'Main Hall': { bg: '#1e3a5f', border: '#2563eb', text: '#93c5fd' },
  'Terrace':   { bg: '#14532d', border: '#16a34a', text: '#86efac' },
  'Private':   { bg: '#3b0764', border: '#9333ea', text: '#d8b4fe' },
  'Bar':       { bg: '#451a03', border: '#d97706', text: '#fcd34d' },
  'VIP':       { bg: '#500724', border: '#db2777', text: '#f9a8d4' },
};
const DEFAULT_ZONE = { bg: '#1f2937', border: '#4b5563', text: '#9ca3af' };
function zoneColor(zone?: string) { return zone ? (ZONE_COLORS[zone] ?? DEFAULT_ZONE) : DEFAULT_ZONE; }

interface Pump {
  id: string;
  name: string;
  sort_order: number;
  status: 'idle' | 'dispensing' | 'inactive';
  fuel_product_id?: string | null;   // A588: the grade it pours (/api/pumps sends the row)
  fuel_tanks?: PumpTank | PumpTank[] | null;   // A588: the tank it draws from, when linked (its level for the gauge)
}

interface ParkingSession {
  id: string;
  bay_id: string;
  vehicle_plate?: string;
  vehicle_type: string;
  rate_per_hour: number;
  started_at: string;
  status: 'open' | 'completed' | 'voided';
}

interface OpenOrder {
  tableId: string | null;
  tableName: string;
  cart: CartItem[];
  covers: number;
  openedAt: number;
  node?: boolean;   // Till stage 3b: this table's tab is shared on the branch node (this till holds its 90s lease)
  orderType?: string; // e.g. 'takeaway' for non-table orders; undefined = derive from tableId
  // 0.6.27: a delivery's rider and fee (the fee is required with the client's 'delivery_fee' switch)
  rider?: string;
  deliveryFee?: string;
  deliveryFree?: boolean;   // 0.6.33: the shop pays the rider; the customer pays no fee
  // parking
  parkingSessionId?: string;
  vehiclePlate?: string;
  ratePerHour?: number;
  // petrol
  pumpId?: string;
  pumpName?: string;
}

interface POSInitResponse {
  products: Product[];
  categories: Category[];
  branchId: string | null;
  variantsByProduct: Record<string, VariantGroup[]>;
  businessType: string;
  businessName: string;
  currency: string;
  loyaltyEnabled: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const VAT_RATE = 16;

function fmt(amount: number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function timeAgo(ts: number, w: Say<typeof SALE_WORDS.en>, ww: Say<typeof WEB_SALE_WORDS.en>) {
  if (!ts || isNaN(ts)) return '—';
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (isNaN(mins) || mins < 1) return ww('justNow');
  if (mins < 60) return w('minutesAgo', { count: mins });
  return ww('hoursMinutes', { h: Math.floor(mins / 60), m: mins % 60 });
}

function deriveMode(raw: string): BusinessMode {
  const t = raw.toLowerCase().replace(/\s+/g, '_');
  const valid: BusinessMode[] = ['restaurant', 'cafe', 'retail', 'minimart', 'parking', 'petrol_station', 'other'];
  return valid.includes(t as BusinessMode) ? (t as BusinessMode) : 'other';
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function CashierScreen() {
  const w = useWords(SALE_WORDS);   // multilingual (phase 2b)
  const ww = useWords(WEB_SALE_WORDS);
  const tw = useWords(TERMS_WORDS);
  const payW = useWords(PAY_WORDS);
  const mw = useMethodWords();
  const nameOf = useItemName();   // multilingual phase 3: menu names in the second language
  const categoryWords = useWords(CATEGORY_WORDS);
  const navigate = useNavigate();
  const { session, clearCashierSession, posApi, hasPermission } = usePOSAuth();

  // A490: the printer settings button is for whoever sets up printers (stations.manage) — was settings.manage.
  const canSetPrinters = hasPermission('stations.manage');
  const { business } = useBusiness();

  // A608: opened from the web dashboard ("Open POS") — "← Dashboard" back, and signing out goes there, never the PIN pad.
  // The web manager portal is retired (owner, 2026-10-29, "yes to all"): its way back to the portal is gone.
  const fromDashboard = session?.fromDashboard === true;
  const exitTo = fromDashboard ? '/dashboard' : '/pos';

  // Guard — only the OWNER is redirected off the cashier screen (they use the full
  // web dashboard, not the POS terminal). Managers and cashiers both belong here:
  // managers hold orders.create and open the POS from their dashboard's "Open POS"
  // button. Previously this bounced anyone whose resolveRoute home wasn't
  // '/pos/cashier' — which kicked managers straight back to /manager, so "Open POS"
  // opened nothing (A206).
  useEffect(() => {
    if (!session) return;
    const dest = resolveRoute(session.permissions, session.role);
    // A608: the owner sells from the dashboard. Till stage 1: not on a Shop POS — there an owner sells with their PIN, as at
    // a desktop POS (docs/designs/ANDROID-APP-DESIGN.md §2).
    if (dest === '/' && !session.fromDashboard && !ownTerminal()) navigate(dest, { replace: true });
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Data (usePOSData hook) ────────────────────────────────────────────────
  // Replaces 7 inline useState declarations + sequential data loading useEffect.
  // Fetches products/categories/variants/tables/pumps/printers/orderMode in
  // parallel via Promise.allSettled — previously sequential (400-600ms slower).
  // NOTE: must be declared BEFORE `businessMode`/view effects below, which read
  // posDataMode — otherwise it's a temporal-dead-zone ReferenceError on render.
  const {
    products,
    categories,
    menus,   // A537
    variantsByProduct,
    tables,
    pumps,
    setPumps,
    branchPrinters,
    comboItems,
    kitchenExclusions,
    notePicks,
    posFeatures,   // 0.6.27
    attendanceDevice,   // A599: punches come from the attendance device — no PIN clock-in here
    etimsEnabled,   // A607: ask for the buyer's KRA PIN
    freeDeliveryAllowed,   // 0.6.33: the owner allows free delivery (the shop pays the rider)
    freeDeliveryOver,      // 0.6.33: …and automatically from this bill amount (null = off)
    receiptLogo,
    receiptHeader,
    receiptFooter,
    receiptPay,   // A450
    brandStrip,   // A547
    customerContent,   // A606: what the customer screen may wear
    businessMode:  posDataMode,
    orderMode:     posDataOrderMode,
    maxDiscountPct,
    paymentMethods,
    paymentMethodsEnabled,   // A429
    offers: branchOffers,    // A445
    platformPricing,         // A619
    scaleSettings,           // A577
    categoryLayout,          // 8n: the branch's side panel or top bar
    loading,
    error:         posDataError,
    reload:        reloadPOSData,
  } = usePOSData();

  // A490: cash in / out and drawer expenses are shifts.cash_movements. A map from before the catalogue (no MAP_MARKER)
  // holds it for everyone (expandMap's open keys), so the 'cashier_no_money_out' switch still applies there to anyone
  // who cannot confirm drawers — exactly as before; migration 134 switches it off and the role decides from then on.
  // A594: shifts.cash_movements is "Record cash in" (with nobody approving it). Float and Expense are offered to everyone on
  // the drawer: without the right a manager approves each one on the spot (their PIN) — a cash in too.
  const mayCashIn = hasPermission('shifts.cash_movements')
    && mayRecordMoneyMovement(posFeatures, maySignedInConfirm(session as any));

  // ── Business mode (from usePOSData) ──────────────────────────────────────
  // posDataMode comes from usePOSData — initialised to 'retail' then updated
  // once the POS init API returns. Aliased to businessMode for compatibility.
  const businessMode = posDataMode;

  // Derived convenience booleans — use these throughout the component
  const isRestaurant   = businessMode === 'restaurant' || businessMode === 'cafe';
  const isParking      = businessMode === 'parking';
  const isPetrol       = businessMode === 'petrol_station';
  const isMinimart     = businessMode === 'minimart';
  const isRetailLike   = businessMode === 'retail' || isMinimart;
  // A573: the business's words (Menus / Departments / Groups …) — lib/businessTerms.ts, the till reads the same file.
  const words          = businessTerms(businessMode, tw);
  // Modes that start on a "slot picker" screen instead of the product grid:
  const hasSlotPicker  = isRestaurant || isParking || isPetrol;

  // ── Sync initial view from businessMode ───────────────────────────────────
  // usePOSData resolves the business mode from /api/pos/init. Once we know
  // the mode, set the initial view to the right slot picker (or products).
  useEffect(() => {
    if (businessMode === 'restaurant' || businessMode === 'cafe') setView('tables');
    else if (businessMode === 'parking')         setView('bays');
    else if (businessMode === 'petrol_station')  setView('pumps');
    else                                         setView('products');
  }, [businessMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const currency = session?.currency ?? 'KES';

  const [activeParkingSessions, setActiveParkingSessions] = useState<Record<string, ParkingSession>>({});

  // ── View state ─────────────────────────────────────────────────────────────
  // restaurant → 'tables' | 'products'
  // parking    → 'bays'   | 'products'
  // petrol     → 'pumps'  | 'products'
  // retail / minimart → always 'products'
  const [view, setView] = useState<'tables' | 'bays' | 'pumps' | 'products'>('products');

  // ── Cart state (useCart hook) ─────────────────────────────────────────────
  // Replaces 12 inline useState + 10 useCallback declarations.
  // All cart mutations are stable references — no cascade re-renders.
  const {
    cart, setCart,
    addToCart:          _addToCart,
    addFuelToCart,
    updateQty,
    removeItem,
    setItemCourse,
    toggleItemHold,
    minimartAddToCart,
    minimartUpdateQty,
    minimartRemoveItem,
    addWeighedToCart,   // A577
    variantProduct,
    selectedVariants,
    openVariantModal,
    closeVariantModal,
    toggleVariantOption,
    confirmVariants:    _confirmVariants,
    fuelEntry, setFuelEntry,
  } = useCart();

  // A578 (owner, 2026-10-23: menus by time of day): a menu outside its hours leaves the top tabs, the panel, the grid,
  // the All tab and search, by this browser's clock — one timer at the next change. Every mode (a restaurant's
  // Breakfast, a shop's licensed-hours alcohol department, a petrol station's shop groups; MinimartPOS through its props).
  // An item scanned or tapped anyway is refused in plain words (isFrozen below). "Show all" for the session: menu.edit.
  const canShowAllMenus = hasPermission('menu.edit');
  const [showAllMenus, setShowAllMenus] = useState(false);
  // A580: "Later" — any staff member sees the closed menus greyed (view only, nothing sold); this session only, never stored.
  const [laterMenus, setLaterMenus] = useState(false);
  const hours = useMenuHours(menus, categories, { cutoff: getWebDayCutoff(), showAll: showAllMenus && canShowAllMenus, later: laterMenus });
  const hoursRef = useRef<Pick<MenuHoursView<unknown, unknown>, 'asleep'> & { words?: PosHoursWords }>(hours);
  hoursRef.current = hours;   // the scanner's listener reads the latest, not the render it was made in
  const menusNow = hours.menus, categoriesNow = hours.categories;

  // A394: an item frozen by a stock count is refused at the counter (the cloud refuses it at payment too).
  const countFreeze = useStockCountFreeze(posApi.get, session?.branchId);
  const { toast: freezeToast, showToast: showFreezeToast, hideToast: hideFreezeToast } = useToast(5000);
  // A563: the owner's "When an item's stock reaches zero" — a tracked item the branch is known to be out of is greyed
  // "Sold out" (or hidden) and refused here; the cloud refuses the sale too (409 SOLD_OUT). Unknown stock sells.
  const { view: stockView, refresh: refreshStockView } = useStockView(posApi.get, session?.branchId);
  const isFrozen = useCallback((product: Product): boolean => {
    const outOfHours = hoursRefusal(product as any, hoursRef.current, hoursRef.current.words, nameOf(product));   // A578: its menu is outside its hours
    if (outOfHours) { showFreezeToast(outOfHours, 'warning'); return true; }
    if (countFreeze.frozen.has(product.id)) {
      showFreezeToast(frozenMessage(countFreeze.ref, nameOf(product), w), 'warning');
      return true;
    }
    if (stockView.mode !== 'sell' && !(product as any).is_fuel) {
      const lines = [...cart.map((i) => ({ product_id: i.product.id, name: i.product.name, quantity: i.quantity })),
        { product_id: product.id, name: product.name, quantity: 1 }];
      const mine = stockRefusals(stockView.mode, stockView, lines).find((r) => r.index === lines.length - 1);
      if (mine) { showFreezeToast(mine.message, 'warning'); return true; }
    }
    return false;
  }, [countFreeze, showFreezeToast, stockView, cart, nameOf, w]);

  // A577: the item sold by weight whose weight is being typed (WeightModal). Every mode — the shop's grid, a
  // restaurant's nyama choma by the kilo, a petrol station's shop.
  const [weighFor, setWeighFor] = useState<Product | null>(null);

  // Adapter: addToCart needs variantsByProduct from usePOSData
  const addToCart = useCallback(
    (product: Product) => {
      if (isFrozen(product)) return;
      if (isSoldByWeight(product as any) && !(product as any).is_fuel) { setWeighFor(product); return; }   // A577: the weight first
      _addToCart(product, variantsByProduct);
    },
    [_addToCart, variantsByProduct, isFrozen],
  );
  /** A577: a scanned code that is a weighing scale's label of one of this business's items → its line; true = handled. */
  const scaleScan = (code: string): boolean => {
    const reading = parseScaleBarcode(code, scaleSettings);
    if (!reading) return false;
    const product = findScaleProduct(products as any[], reading.itemCode) as Product | undefined;
    if (!product) { showFreezeToast(w('noScaleCode', { code: reading.itemCode }), 'warning'); return true; }
    if (!isFrozen(product)) addWeighedToCart(product, scaleLine(Number(product.base_price), reading));
    return true;
  };
  const scaleScanRef = useRef(scaleScan);
  scaleScanRef.current = scaleScan;
  const minimartAddToCartChecked = useCallback(
    (product: Product, qty?: number) => { if (!isFrozen(product)) minimartAddToCart(product, qty); },
    [minimartAddToCart, isFrozen],
  );

  // Adapter: confirmVariants in the original file reads variantsByProduct directly.
  // The hook's version takes modifiers as a param; the original reads them from
  // selectedVariants + variantsByProduct internally. We keep the hook's logic
  // and pass an empty array for modifiers (modifiers are handled separately).
  const confirmVariants = useCallback(() => {
    _confirmVariants([]);
  }, [_confirmVariants]);

  // ── Order state ────────────────────────────────────────────────────────────
  const [openOrders, setOpenOrders] = useState<Record<string, OpenOrder>>({});
  const [activeKey, setActiveKey] = useState<string | null>(null);
  // ── Till stage 3b: shared tables (the branch node's held orders). `tabsHost` is non-null ONLY on a tablet that joined a
  // branch server AND a restaurant; a browser / server-less / non-restaurant POS leaves it null and every branch-tabs call
  // and merge below is inert — the selling screen is byte-for-byte unchanged. ──────────────────────────────────────────
  const tabsHost = isRestaurant ? branchTabsHost() : null;
  const [nodeTabs, setNodeTabs] = useState<BranchTab[]>([]);
  const [heldTab, setHeldTab] = useState<BranchTab | null>(null);
  // Till stage 3b manager take-over (owner 2026-11-15): from the read-only "Held by <name>" overlay, a manager can take a
  // LIVE lock by typing their PIN — the NODE verifies it and tables.manage before it overrides the holder (the till never
  // decides). `pin` is what they typed; `err` is the node's refusal shown under the field; `busy` guards a double-submit.
  const [takeOverPin, setTakeOverPin] = useState('');
  const [takeOverErr, setTakeOverErr] = useState<string | null>(null);
  const [takingOver, setTakingOver] = useState(false);
  const closeHeld = () => { setHeldTab(null); setTakeOverPin(''); setTakeOverErr(null); setTakingOver(false); };
  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;

  // ── A367: notes — one on each line (on the cart item) and one on the whole order, kept per open order (the table,
  // bay or pump; '' for a quick sale). An order with no items has no note, so an emptied cart drops it.
  const [orderNotes, setOrderNotes] = useState<Record<string, string>>({});
  const [noteFor, setNoteFor] = useState<number | 'order' | null>(null);
  const noteKey = activeKey ?? '';
  const orderNote = orderNotes[noteKey] ?? '';
  const setOrderNote = (note: string | null) => setOrderNotes(prev => {
    const n = { ...prev };
    if (note) n[noteKey] = note; else delete n[noteKey];
    return n;
  });
  useEffect(() => {
    if (cart.length === 0 && orderNotes[noteKey]) setOrderNote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.length, noteKey]);
  const setLineNote = (index: number, note: string | null) =>
    setCart(prev => prev.map((it, i) => (i === index ? { ...it, notes: note } : it)));


  // ── UI state ───────────────────────────────────────────────────────────────
  const [activeCategory, setActiveCategory] = useState('all');
  // A428 (owner, 2026-10-09: "how can the cashier view menu description for ease of explaining to the customer?"):
  // the ⓘ on a product opens its description — nothing is added until "Add to order".
  const [infoProduct, setInfoProduct] = useState<any | null>(null);
  const [search, setSearch] = useState('');
  const [barcodeBuffer, setBarcodeBuffer] = useState('');
  const [showCoversModal, setShowCoversModal] = useState(false);
  const [pendingTable, setPendingTable] = useState<Table | null>(null);
  const [covers, setCovers] = useState(2);
  // Parking modals
  const [showParkingModal, setShowParkingModal] = useState(false);
  const [pendingBay, setPendingBay] = useState<Table | null>(null);
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleType, setVehicleType] = useState('car');
  const [ratePerHour, setRatePerHour] = useState(200);
  // Petrol modal
  const [showPumpModal, setShowPumpModal] = useState(false);
  const [pendingPump, setPendingPump] = useState<Pump | null>(null);
  // Android hardware back closes the topmost open overlay (hooks/useBackDismiss.ts); inert on web/desktop. closeFuelKeypad
  // is a hoisted function declaration below, safe to reference here.
  useBackDismiss(() => { setShowCoversModal(false); setPendingTable(null); }, showCoversModal);
  useBackDismiss(() => { setShowParkingModal(false); setPendingBay(null); }, showParkingModal);
  useBackDismiss(() => { setShowPumpModal(false); setPendingPump(null); }, showPumpModal);
  useBackDismiss(closeFuelKeypad, !!fuelEntry);
  // Owner, 2026-11-09 ("back doesn't work"): with an order open and a slot picker to return to (restaurant / parking /
  // petrol), the hardware/gesture back goes order → tables (goBackToSlotPicker, the "← Tables" action). It sits BELOW any
  // open overlay in the LIFO stack, so a back press closes a modal first and leaves the order only on the next press. A
  // products-only business (minimart / retail) has nowhere to go back to, so nothing is registered and back is a no-op there.
  useBackDismiss(goBackToSlotPicker, (isRestaurant || isParking || isPetrol) && view === 'products' && !!activeKey);
  // Fuel entry state now comes from useCart hook above

  const [now, setNow] = useState(Date.now());
  const [showLockConfirm, setShowLockConfirm] = useState(false);
  const [showPayment,      setShowPayment]      = useState(false);
  const [showZReport,      setShowZReport]      = useState(false);
  const [showTransfer,     setShowTransfer]      = useState(false);
  const [showRoomCharge,   setShowRoomCharge]    = useState(false);
  const [transferTarget,   setTransferTarget]    = useState<string | null>(null);
  const [paymentEvenSplit, setPaymentEvenSplit]  = useState(false); // A151: open PaymentModal in even-split mode
  const [roomNumber,       setRoomNumber]        = useState('');
  const [roomGuestName,    setRoomGuestName]      = useState('');
  const [roomCharging,     setRoomCharging]       = useState(false);
  // Synchronous double-post guard. setRoomCharging(true) only disables the button
  // on the next render; this direct-create path also mints a fresh order number
  // each call, so a fast double-tap would post two room charges. The ref flips in
  // this tick, closing the window (register A79).
  const roomChargeRef = useRef(false);
  const [roomChargeError,  setRoomChargeError]    = useState('');
  const [currentShift, setCurrentShift] = useState<Shift | null>(null);
  const [shiftModal, setShiftModal] = useState<ShiftModalMode | null>(null);
  // A462 (owner, 2026-10-13: "when an owner force closes a till it cascades to all tills, both desktop and web"): the web POS
  // learns within 20 s that its drawer was closed elsewhere — force-closed, or closed with a count by a manager or the owner —
  // stops selling into it and asks for a new shift. It used to keep the shift it loaded until the page was reloaded.
  const [closedElsewhere, setClosedElsewhere] = useState<string | null>(null);
  // A463 (owner, 2026-10-13: "make it mobile responsive"): on a phone the products fill the screen and the cart opens as
  // a full-screen sheet from a bar at the bottom — the cart sat beside the products at a fixed 320 px, leaving them ~40.
  const [isPhone, setIsPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  const [cartSheet, setCartSheet] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const on = () => { setIsPhone(mq.matches); if (!mq.matches) setCartSheet(false); };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // Android Shop POS: cache the client's logo AND brand colours (from pos/init) so the native shell — the PIN pad, the
  // start and setup screens — wears them before the next sign-in, as the desktop lock screen does (A368). Written only on
  // the tablet; the web/desktop POS never touch these keys.
  useEffect(() => {
    if (shopPosHost() === null) return;
    const b = customerContent?.brand;
    try {
      if (b?.logo) localStorage.setItem('swiftpos_shop_logo', b.logo);
      if (b && (b.primaryHex || b.secondaryHex || b.accentHex)) {
        localStorage.setItem('swiftpos_shop_brand', JSON.stringify({ primary: b.primaryHex, secondary: b.secondaryHex, accent: b.accentHex }));
      }
    } catch { /* storage off: the shell shows the default mark and teal accent */ }
  }, [customerContent]);
  // Phone POS: the shared POS text is sized for a desktop monitor; bump the read-at-a-glance sizes a notch on a phone.
  const big = (base: React.CSSProperties, px: number): React.CSSProperties => (isPhone ? { ...base, fontSize: px } : base);
  const [showPrinterSettings, setShowPrinterSettings] = useState(false);
  const { settings: printerSettings, save: savePrinterSettings, reset: resetPrinterSettings } = usePrinterSettings();
  // branchPrinters comes from usePOSData hook above
  const [showDrawer, setShowDrawer] = useState(false);
  // Owner, 2026-11-09: the phone's "⋯ More" sheet (dark mode, help, and any gated cash actions) from the bottom nav.
  const [showMore, setShowMore] = useState(false);
  useBackDismiss(() => setShowMore(false), showMore);   // Android back closes the More sheet
  const [discountState, setDiscountState] = useState<DiscountState | null>(null);
  const [floorMode, setFloorMode]         = useState(true);
  // A188: only use the absolute-positioned floor plan when tables actually carry a
  // saved layout. Without it every tile falls back to (40,40) and stacks into one
  // box — the desktop TablesView guards this the same way (hasLayout → grid).
  const hasLayout = tables.some((t: Table) => t.pos_x != null && t.pos_y != null);
  const [loyaltyState, setLoyaltyState] = useState<LoyaltyState | null>(null);
  const [buyer, setBuyer] = useState<any>(null);   // A607: the customer's details for this sale (SaleCustomerPanel)
  const [showBuyer, setShowBuyer] = useState(false);

  // ── Theme — light is default for POS ──────────────────────────────────────
  const [posTheme, setPosTheme] = useState<'light' | 'dark'>(() =>
    (localStorage.getItem('swiftpos_pos_theme') as 'light' | 'dark') ?? 'light'
  );
  function togglePosTheme() {
    setPosTheme(t => {
      const next = t === 'light' ? 'dark' : 'light';
      localStorage.setItem('swiftpos_pos_theme', next);
      return next;
    });
  }

  // ── Restaurant order model (from usePOSData) ─────────────────────────────
  // 'pay_first'   — charge at counter, KDS ticket fires on payment (default)
  // 'order_first' — send to kitchen first, charge when customer is ready
  const orderMode = posDataOrderMode;
  // For order-first: track the DB order id once it's been sent to kitchen
  const [sentOrderIds, setSentOrderIds] = useState<Record<string, string>>({}); // tableKey → orderId
  const [sentOrderNumbers, setSentOrderNumbers] = useState<Record<string, string>>({}); // 0.6.28: the number on its ticket

  // ── Variant modal state — from useCart hook above ───────────────────────────

  // ── Clock ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // ── Barcode scanner listener (plain retail only — NOT minimart) ────────────
  // MinimartPOS has its own full-featured scanner with PLU/EAN-13/weight decode.
  // Running both simultaneously would double-fire every scan.
  // A577: a petrol station's shop scans too, while its grid is showing (never on the pumps).
  useEffect(() => {
    if (!((isRetailLike && !isMinimart) || (isPetrol && view === 'products'))) return;
    let buffer = '';
    let timer: ReturnType<typeof setTimeout>;

    const onKey = (e: KeyboardEvent) => {
      clearTimeout(timer);
      if (e.key === 'Enter' && buffer.length > 4) {
        if (scaleScanRef.current(buffer)) { buffer = ''; return; }   // A577: a scale label (21–29) — never a 20 code
        const found = products.find(p => (p as any).barcode === buffer);
        if (found) addToCart(found);
        buffer = '';
        return;
      }
      if (e.key.length === 1) buffer += e.key;
      // Reset buffer if no new keystroke within 80 ms (human typing, not scanner)
      timer = setTimeout(() => { buffer = ''; }, 80);
    };

    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(timer); };
  }, [isRetailLike, isPetrol, view, products]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load data ──────────────────────────────────────────────────────────────
  // Fully handled by usePOSData hook above. Products, categories, variants,
  // tables/bays/pumps, printers, and orderMode are all fetched in parallel
  // via Promise.allSettled. QZ Tray is also connected there.

  // ── Check / open shift on mount ───────────────────────────────────────────
  useEffect(() => {
    if (!session) return;
    posApi.get<Shift | null>(currentShiftPath(session.branchId))
      .then(async (shift) => {
        // A343 (owner, 2026-09-27): the cashier who OPENED the running shift — or already chose to join it on this
        // browser — goes straight in. Anyone else is asked: join it, or start their own shift on the web till.
        // Till stage 1: on a Shop POS (its own POS, lib/shopPos.ts) whoever signs in sells into its running shift, as on the
        // desktop — there is no web till to choose instead.
        if (shift && (ownTerminal() || mayEnterSilently(shift as any, session.staffId))) {
          setCurrentShift(shift);
          return;
        }
        // A273 follow-up (owner, 2026-09-26): if THIS cashier already has a drawer open — on one of the branch's tills
        // (opened on the desktop or another web tab) or, since A343, on the web till — join it silently: no picker, no
        // float. Anything else (none, several, or a lookup failure) falls back to the picker, which shows which are open.
        const branchId = session.branchId;
        if (branchId) {
          try {
            const [tills, webTill] = await Promise.all([
              loadTills((path) => posApi.get(path), branchId),
              loadWebTill((path) => posApi.get(path), branchId),
            ]);
            const mine = ownOpenDrawer(tills, webTill, session.staffId);
            if (mine) {
              setCoveredTerminal(mine.kind === 'till' ? mine.till : null);   // the web till covers no till
              const joined = await posApi.get<Shift | null>(currentShiftPath(branchId));
              if (joined) { setCurrentShift(joined); return; }
              setCoveredTerminal(null);
            }
          } catch { /* fall through to the picker */ }
        }
        setShiftModal('open');
      })
      // A274: a failed /current check means the shift state is UNKNOWN, which is
      // not the same as knowing none is open (mirrors the cloud's own /open guard
      // comment). Never fall through to a sellable screen on an unknown shift —
      // prompt to open. If one already exists, POST /open answers 409 with a clear
      // message rather than a silent shift_id:null sale.
      .catch(() => setShiftModal('open'));
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps


  useEffect(() => {
    const id = currentShift?.id;
    if (!id) return;
    let live = true;
    const check = async () => {
      try {
        const rows = await posApi.get<Array<{ id: string; status: string; close_method?: string | null; closed_by?: string | null; closed_by_name?: string | null }>>(
          `/api/shifts/state?ids=${encodeURIComponent(id)}`);
        const st = Array.isArray(rows) ? rows.find((r) => r.id === id) : null;
        if (!live || !st || st.status === 'open') return;
        if (st.closed_by && st.closed_by === session?.staffId) return;   // closed here, by this cashier (Close shift)
        setCurrentShift(null);
        const forced = st.close_method === 'forced' || st.status === 'force_closed';
        setClosedElsewhere(st.closed_by_name
          ? ww(forced ? 'shiftForceClosedBy' : 'shiftClosedBy', { name: st.closed_by_name })
          : ww(forced ? 'shiftForceClosedElsewhere' : 'shiftClosedElsewhere'));
        setShiftModal('open');
      } catch { /* checked again in 20 s */ }
    };
    const t = setInterval(() => { void check(); }, 20_000);
    return () => { live = false; clearInterval(t); };
  }, [currentShift?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── A445: offers apply by themselves (shared/offers.ts, the till's and the cloud's rules) ──────────────────────
  // The old promotions here were shown on the cart but never charged or stored. Offers come with the menu (pos/init)
  // and run by this clock, ticked every 30 s so a happy hour starts and ends on time.
  const [offerClock, setOfferClock] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setOfferClock(new Date()), 30_000); return () => clearInterval(t); }, []);

    // ── Sync active cart to openOrders ────────────────────────────────────────
  useEffect(() => {
    if (!activeKey) return;
    setOpenOrders((prev) => {
      if (!prev[activeKey]) return prev;
      return { ...prev, [activeKey]: { ...prev[activeKey], cart } };
    });
  }, [cart, activeKey]);

  // ── Till stage 3b: shared-table effects (all inert when tabsHost is null) ───────────────────────────────────────────
  // Keep the branch node's open tabs, refreshed on entering the tables grid and every ~5s while on it (not inside an
  // order), so another till's tables show occupied + "Held by" near-live.
  useEffect(() => {
    if (!tabsHost || !session?.branchId) { setNodeTabs([]); return; }
    let live = true;
    const branchId = session.branchId;
    const load = () => { void tabsHost.listTabs(branchId).then((rows) => { if (live) setNodeTabs(rows); }).catch(() => { /* best-effort: a branch-server hiccup leaves the grid on local tabs (A410); the 5s poll retries */ }); };
    load();
    const t = setInterval(() => { if (view !== 'products') load(); }, 5000);
    return () => { live = false; clearInterval(t); };
  }, [tabsHost, session?.branchId, view]);
  // While holding a shared tab, renew its 90s lease on edits (debounced). 'lost' = another till took it over → say so and
  // drop back to the tables grid, never silently keep editing a stolen tab.
  useEffect(() => {
    if (!tabsHost || !activeKey) return;
    const oo = openOrders[activeKey];
    if (!oo?.node) return;
    const label = oo.tableName;
    const h = setTimeout(() => {
      void tabsHost.updateTab(activeKey, cartRef.current, label).then((res) => {
        if (tabEditLost(res)) { showFreezeToast(ww('tableTakenOver'), 'warning'); goBackToSlotPicker(); }
      }).catch(() => { /* best-effort: a failed lease renew retries on the next edit / the 60s heartbeat */ });
    }, 1500);
    return () => clearTimeout(h);
  }, [cart, activeKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  // An open-but-idle shared tab would lapse in 90s; a ~60s heartbeat renews the lease so a waiter standing at the table
  // doesn't lose it.
  useEffect(() => {
    if (!tabsHost || !activeKey) return;
    const oo = openOrders[activeKey];
    if (!oo?.node) return;
    const label = oo.tableName;
    const t = setInterval(() => { void tabsHost.updateTab(activeKey, cartRef.current, label).catch(() => { /* best-effort: the next heartbeat retries the lease */ }); }, 60000);
    return () => clearInterval(t);
  }, [activeKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── Table actions (restaurant) ─────────────────────────────────────────────

  const nodeTabFor = (id: string): BranchTab | undefined => (tabsHost ? nodeTabs.find((t) => t.id === id) : undefined);
  function tableStatus(table: Table): 'free' | 'occupied' {
    return tabOccupied(!!openOrders[table.id], !!nodeTabFor(table.id)) ? 'occupied' : 'free';
  }

  const [showClearTableModal, setShowClearTableModal] = useState(false);
  const [tableToClear, setTableToClear] = useState<Table | null>(null);

  function openCovers(table: Table) { setPendingTable(table); setCovers(2); setShowCoversModal(true); }
  function onTableTap(table: Table) {
    // Till stage 3b: our own open order → the resume/clear modal; a table held on the branch (not here) → try to claim
    // it; free → open covers (today). When tabsHost is null this is always 'resume-local' or 'open-free' (unchanged).
    const act = tabTapAction(!!openOrders[table.id], !!nodeTabFor(table.id), !!tabsHost);
    if (act === 'resume-local') { setTableToClear(table); setShowClearTableModal(true); return; }
    if (act === 'take-node') { void takeNodeTab(table); return; }
    openCovers(table);
  }

  // Till stage 3b: a table held on the branch (not here). Claim it — a lapsed lease auto-wins (toast), a LIVE lock opens
  // the read-only "Held by <name>" browse, and no server/answer falls back to opening it fresh (local-only).
  async function takeNodeTab(table: Table) {
    const node = nodeTabFor(table.id);
    if (!tabsHost || !node) { openCovers(table); return; }
    const res = await tabsHost.claimTab(node.id, session?.staffName ?? 'Cashier');
    const action = tabClaimAction(res, table.name);
    if (action.kind === 'open') {
      const loaded = action.cart as CartItem[];
      setOpenOrders((prev) => ({ ...prev, [table.id]: {
        tableId: table.id, tableName: table.name, cart: loaded, covers: 2, openedAt: Date.now(), node: true } }));
      setActiveKey(table.id); setCart(loaded); setView('products');
      if (action.toast) showFreezeToast(action.toast, 'warning');
    } else if (action.kind === 'held') {
      setHeldTab(node);
    } else {
      openCovers(table);   // unreachable → today's local path
    }
  }

  // Till stage 3b manager take-over (owner 2026-11-15): from the read-only "Held by <name>" overlay, the manager types
  // their PIN and we ask the NODE to force-claim. The node (not this till) verifies the PIN against the branch roster and
  // that they hold tables.manage; on a yes it returns the cart and we open the order exactly as a normal claim does, and
  // the previous holder is dropped on their next lease-renew (the editLost path). On a no we keep the overlay and show why.
  async function takeOverHeld() {
    const node = heldTab;
    const branchId = session?.branchId;
    if (!tabsHost || !node || !branchId || takingOver) return;
    const pin = takeOverPin.trim();
    if (!pin) { setTakeOverErr(ww('takeOverNeedsPin')); return; }
    setTakingOver(true); setTakeOverErr(null);
    const res = await tabsHost.forceClaim(node.id, session?.staffName ?? 'Cashier', pin, branchId);
    const table = tables.find((t: Table) => t.id === node.id);
    const action = tabTakeOverAction(res, table?.name ?? node.label ?? 'the table');
    if (action.kind === 'open') {
      const loaded = action.cart as CartItem[];
      setOpenOrders((prev) => ({ ...prev, [node.id]: {
        tableId: node.id, tableName: table?.name ?? node.label ?? 'Table', cart: loaded, covers: 2, openedAt: Date.now(), node: true } }));
      setActiveKey(node.id); setCart(loaded); setView('products');
      closeHeld();
      showFreezeToast(action.toast, 'warning');
    } else {
      // 'refused' (wrong PIN / no permission / too many tries) or 'retry' (server silent) — keep the overlay, show why, clear the PIN.
      setTakingOver(false);
      setTakeOverPin('');
      setTakeOverErr(action.message);
    }
  }

  function clearTable(table: Table) {
    if (!sentTabGuard(table.id)) { setShowClearTableModal(false); setTableToClear(null); return; }   // 0.6.28
    if (tabsHost && (openOrders[table.id]?.node || nodeTabFor(table.id))) void tabsHost.deleteTab(table.id, 'cleared');   // 3b: remove it on the branch (audited)
    setOpenOrders(prev => {
      const next = { ...prev };
      delete next[table.id];
      return next;
    });
    if (activeKey === table.id) {
      setActiveKey(null);
      setCart([]);
    }
    setShowClearTableModal(false);
    setTableToClear(null);
  }

  function confirmCovers() {
    if (!pendingTable) return;
    const table = pendingTable;
    const key = table.id;
    const shared = !!tabsHost;   // Till stage 3b: share this table on the branch node
    setOpenOrders((prev) => ({
      ...prev,
      [key]: {
        tableId: table.id,
        tableName: table.name,
        cart: [],
        covers,
        openedAt: Date.now(),
        ...(shared ? { node: true } : {}),
      },
    }));
    setActiveKey(key);
    setCart([]);
    setShowCoversModal(false);
    setPendingTable(null);
    setView('products');
    if (shared && tabsHost && session?.branchId) {
      const name = session.staffName ?? 'Cashier';
      const branchId = session.branchId;
      void (async () => {
        await tabsHost.registerTab({ id: key, branch_id: branchId, order_number: '', label: table.name, order_type: 'dine_in', table_number: table.name, cart: [], opened_by: name });
        await tabsHost.claimTab(key, name);
      })();
    }
  }

  // Till stage 3b: resume a table we already hold locally. On a shared tab, re-claim first (renew our lease); if it was
  // taken over while we were away, show the read-only "Held by <name>" instead of silently resuming.
  async function resumeTable(table: Table, order: OpenOrder) {
    if (tabsHost && order.node) {
      const action = tabClaimAction(await tabsHost.claimTab(table.id, session?.staffName ?? 'Cashier'), table.name);
      if (action.kind === 'held') {
        const nt = nodeTabFor(table.id);
        if (nt) setHeldTab(nt); else showFreezeToast(ww('tableInUse', { table: table.name }), 'warning');
        return;
      }
      if (action.kind === 'open' && Array.isArray(action.cart) && action.cart.length) {
        const loaded = action.cart as CartItem[];
        setOpenOrders((prev) => ({ ...prev, [table.id]: { ...prev[table.id], cart: loaded, node: true } }));
        setActiveKey(table.id); setCart(loaded); setView('products');
        if (action.toast) showFreezeToast(action.toast, 'warning');
        return;
      }
      // 'open' with an empty node cart, or 'fallback' → resume our local copy below
    }
    setActiveKey(table.id); setCart(order.cart); setView('products');
  }

  // Start a non-table takeaway order (restaurant/cafe). No table, no covers —
  // flagged order_type = 'takeaway' so packaging deducts and the KOT/receipt
  // read correctly.
  function startTakeaway() {
    const key = `takeaway-${Date.now()}`;
    setOpenOrders((prev) => ({
      ...prev,
      [key]: {
        tableId: null,
        tableName: 'Takeaway',
        cart: [],
        covers: 0,
        openedAt: Date.now(),
        orderType: 'takeaway',
      },
    }));
    setActiveKey(key);
    setCart([]);
    setView('products');
  }

  function goBackToSlotPicker() {
    if (activeKey) {
      if (tabsHost && openOrders[activeKey]?.node) void tabsHost.releaseTab(activeKey);   // 3b: free the lock; the tab stays registered for another till
      setOpenOrders((prev) => ({
        ...prev,
        [activeKey]: { ...prev[activeKey], cart },
      }));
    }
    setActiveKey(null);
    setCart([]);
    setCartSheet(false);   // phone: close the full-screen cart so the tables/bays/pumps grid shows, not an empty "New Order" sheet
    if (isRestaurant) setView('tables');
    else if (isParking) setView('bays');
    else if (isPetrol) setView('pumps');
  }

  // ── Bay actions (parking) ─────────────────────────────────────────────────

  function bayStatus(bay: Table): 'free' | 'occupied' {
    const session = activeParkingSessions[bay.id];
    return session?.status === 'open' ? 'occupied' : 'free';
  }

  function onBayTap(bay: Table) {
    const existing = openOrders[bay.id];
    if (existing) {
      setActiveKey(bay.id);
      setCart(existing.cart);
      setView('products');
      return;
    }
    setPendingBay(bay);
    setVehiclePlate('');
    setVehicleType('car');
    setRatePerHour(200);
    setShowParkingModal(true);
  }

  async function confirmParking() {
    if (!pendingBay) return;
    const key = pendingBay.id;

    // Helper to apply session locally (used as both primary and fallback)
    const applyLocally = (sessionId: string) => {
      setActiveParkingSessions(prev => ({
        ...prev,
        [key]: { id: sessionId, bay_id: pendingBay!.id, vehicle_plate: vehiclePlate, vehicle_type: vehicleType, rate_per_hour: ratePerHour, started_at: new Date().toISOString(), status: 'open' },
      }));
      setOpenOrders(prev => ({
        ...prev,
        [key]: { tableId: pendingBay!.id, tableName: pendingBay!.name, cart: [], covers: 1, openedAt: Date.now(), parkingSessionId: sessionId, vehiclePlate, ratePerHour },
      }));
      setActiveKey(key);
      setCart([]);
      setShowParkingModal(false);
      setPendingBay(null);
      setView('products');
    };

    try {
      // Persist to backend — critical for reports and multi-device accuracy
      const created = await posApi.post<{ id: string }>('/api/parking-sessions', {
        branch_id:     session?.branchId,
        bay_id:        pendingBay.id,
        vehicle_plate: vehiclePlate || null,
        vehicle_type:  vehicleType,
        rate_per_hour: ratePerHour,
      });
      applyLocally(created.id);
    } catch (err: any) {
      console.error('[parking] Failed to open session on server, using local ID:', err.message);
      applyLocally(`ps-${Date.now()}`);
    }
  }

  // Compute parking bill for the active order
  function getParkingBill(): { hours: number; amount: number } | null {
    if (!isParking || !activeKey) return null;
    const order = openOrders[activeKey];
    if (!order?.parkingSessionId) return null;
    const session = activeParkingSessions[order.tableId!];
    if (!session) return null;
    const hours = Math.max(1, Math.ceil((Date.now() - new Date(session.started_at).getTime()) / 3600000));
    return { hours, amount: hours * (order.ratePerHour ?? 0) };
  }

  // ── Pump actions (petrol) ─────────────────────────────────────────────────

  // 2026-11-04: a pump's state by the desktop's rule (@zaptill/core/forecourt pumpState): Off, No price, Selected (the
  // open sale's pump), In use (another open sale on it, or the cloud says it is dispensing), Idle.
  function pumpCardState(pump: Pump) {
    const price = Number(fuelById.get(pump.fuel_product_id ?? '')?.base_price) || 0;
    const onSale = new Set(Object.values(openOrders).map(o => o.pumpId).filter((id): id is string => !!id));
    const selected = activeKey ? openOrders[activeKey]?.pumpId ?? null : null;
    return pumpState({ id: pump.id, name: pump.name, status: pump.status, fuel_product_id: pump.fuel_product_id ?? null,
      fuel_product_name: null, price_per_litre: price }, selected, onSale);
  }

  // Owner, 2026-11-05 (one design, the desktop's): a pump tapped opens the fuel keypad for its grade. The pump's sale
  // opens — and the pump is activated — only when fuel is added, so a keypad closed without a sale leaves nothing behind.
  // A pump already on an open sale switches to that sale first (more fuel goes on it). A pump with no priced grade keeps
  // the old way: Activate, then the grade from the nozzle strip.
  const [keypadPump, setKeypadPump] = useState<Pump | null>(null);
  const saleOfPump = (pumpId: string) => Object.entries(openOrders).find(([, o]) => o.pumpId === pumpId);

  function onPumpTap(pump: Pump) {
    const existing = saleOfPump(pump.id);
    if (existing) {
      const [key, order] = existing;
      setActiveKey(key);
      setCart(order.cart);
    }
    const grade = fuelById.get(pump.fuel_product_id ?? '');
    if (grade && Number(grade.base_price) > 0) {
      setKeypadPump(pump);
      setFuelEntry(grade);
      return;
    }
    if (existing) { setView('products'); return; }
    setPendingPump(pump);
    setShowPumpModal(true);
  }

  /** The keypad's Add: the pump's sale opens first when it has none, then the fuel line goes on the active sale. */
  function addPumpFuel(grade: Product, litres: number, amount: number) {
    if (keypadPump && !saleOfPump(keypadPump.id)) openPumpSale(keypadPump);
    addFuelToCart(grade, litres, amount);
    setKeypadPump(null);
  }

  function closeFuelKeypad() {
    setFuelEntry(null);
    setKeypadPump(null);
  }

  /** A new open sale for the pump, made the active one, and the pump activated (the cloud's answer is not waited for). */
  function openPumpSale(pump: Pump) {
    const key = `pump-${pump.id}-${Date.now()}`;
    setPumps(prev => prev.map(p => (p.id === pump.id ? { ...p, status: 'dispensing' } : p)));
    setOpenOrders(prev => ({
      ...prev,
      [key]: { tableId: null, tableName: pump.name, cart: [], covers: 1, openedAt: Date.now(), pumpId: pump.id, pumpName: pump.name },
    }));
    setActiveKey(key);
    setCart([]);
    posApi.patch(`/api/pumps/${pump.id}/activate`, {})
      .catch((err: any) => console.error('[pump] Failed to activate on server:', err.message));   // this screen still shows it
  }

  function confirmPump() {
    if (!pendingPump) return;
    openPumpSale(pendingPump);
    setShowPumpModal(false);
    setPendingPump(null);
    setView('products');
  }

  // ── Retail: park / resume ─────────────────────────────────────────────────

  function parkOrder() {
    if (!activeKey && cart.length === 0) return;
    const key = activeKey ?? `parked-${Date.now()}`;
    const label = `Order ${Object.keys(openOrders).length + 1}`;
    if (cart.length > 0) {
      setOpenOrders((prev) => ({
        ...prev,
        [key]: {
          tableId: null,
          tableName: label,
          cart,
          covers: 1,
          openedAt: prev[key]?.openedAt ?? Date.now(),
        },
      }));
    }
    setActiveKey(null);
    setCart([]);
  }

  // A264: the in-cart order-type selector sets the active order's recorded type
  // (dine_in / takeaway / delivery), mirroring the desktop toggle. Keeps the same
  // table association — it changes what the order is booked as, not its key.
  function setActiveOrderType(val: 'dine_in' | 'takeaway' | 'delivery') {
    if (!activeKey) return;
    setOpenOrders(prev => prev[activeKey]
      ? { ...prev, [activeKey]: { ...prev[activeKey], orderType: val,
          ...(val !== 'delivery' ? { rider: undefined, deliveryFee: undefined, deliveryFree: undefined } : {}) } }
      : prev);
    setDeliveryMsg('');
  }

  // 0.6.27: the active delivery's rider / fee, and the check before Charge ('delivery_fee' switch).
  const [deliveryMsg, setDeliveryMsg] = useState('');
  function setActiveDelivery(patch: { rider?: string; deliveryFee?: string; deliveryFree?: boolean }) {
    if (!activeKey) return;
    setOpenOrders(prev => prev[activeKey] ? { ...prev, [activeKey]: { ...prev[activeKey], ...patch } } : prev);
    setDeliveryMsg('');
  }
  const activeRider = activeKey ? openOrders[activeKey]?.rider ?? '' : '';
  const activeFeeText = activeKey ? openOrders[activeKey]?.deliveryFee ?? '' : '';
  // 0.6.33: free delivery — offered when the owner allows it; the fee is still entered (the rider is paid it).
  const activeRiderFee = posFeatures.delivery_fee && getOrderType() === 'delivery' ? cleanDeliveryFee(activeFeeText) : 0;
  /** Open the payment screen — unless a delivery still needs its rider or fee. */
  function openPayment(evenSplit: boolean) {
    const problem = deliveryProblem(posFeatures.delivery_fee, getOrderType(), activeRider, activeFeeText);
    if (problem) { setDeliveryMsg(problem); return; }
    setPaymentEvenSplit(evenSplit); setShowPayment(true);
  }

  // A464: the phone's cart bar — the item count, the open order (table / bay / pump) and, for 2 s, the item just added
  // (the cart is out of sight on a phone, so the tap needs an answer).
  const cartCount = cart.reduce((n, i) => n + (Number(i.quantity) || 0), 0);
  const activeOrder = activeKey ? openOrders[activeKey] : undefined;
  const activeOrderLabel = !activeOrder ? ''
    : isPetrol ? (activeOrder.pumpName || activeOrder.tableName || '')
    : isParking ? (activeOrder.vehiclePlate || activeOrder.tableName || '')
    : (activeOrder.tableName || '');
  const [cartFlash, setCartFlash] = useState<string | null>(null);
  const cartQtyRef = useRef<Record<string, number> | null>(null);
  const cartKeyRef = useRef<string | null>(null);
  const cartFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const now: Record<string, number> = {};
    const names: Record<string, string> = {};
    for (const i of cart) {
      now[i.product.id] = (now[i.product.id] ?? 0) + (Number(i.quantity) || 0);
      names[i.product.id] = nameOf(i.product);
    }
    const before = cartKeyRef.current === activeKey ? cartQtyRef.current : null;   // another table's order is not "adding"
    cartQtyRef.current = now;
    cartKeyRef.current = activeKey;
    if (!before) return;   // the first render, or a switched / resumed order: nothing was just added
    const added = Object.keys(now).find(id => now[id] > (before[id] ?? 0));
    if (!added) return;
    const delta = now[added] - (before[added] ?? 0);
    setCartFlash(`+ ${names[added]} ×${Number.isInteger(delta) ? delta : delta.toFixed(2)}`);
    if (cartFlashTimer.current) clearTimeout(cartFlashTimer.current);
    cartFlashTimer.current = setTimeout(() => setCartFlash(null), 2000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart]);
  useEffect(() => () => { if (cartFlashTimer.current) clearTimeout(cartFlashTimer.current); }, []);

  // A537 (owner, 2026-10-20: "the menu categories at the top, can we add them to the left like a hamburger, which can
  // collapse, and it should start collapsed by default?"): the category bar (and A464's fade at its right edge) became a
  // left panel behind ☰ — collapsed at start, pinned open if the cashier pins it, the business's menus as tabs on top.
  // 8n (owner, 2026-11-05): the branch's choice — with 'top', CategoryBar instead of ☰, the chip and the panel.
  const catPanel = useCategoryPanel(categoryLayout, shopPosHost() === null);   // 8n; no category pin on the Android Shop POS
  const activeMenu = catPanel.prefs.menu;
  const menuCats = useMemo(() => categoriesForMenu(categoriesNow, menusNow, activeMenu), [categoriesNow, menusNow, activeMenu]);
  const menuFilterScope = useMemo(() => menuScope(categoriesNow, menusNow, activeMenu), [categoriesNow, menusNow, activeMenu]);
  // A menu change can take the chosen category away: back to All.
  useEffect(() => {
    const keep = resolveCategory(activeCategory, menuCats);
    if (keep !== activeCategory) setActiveCategory(keep);
  }, [menuCats, activeCategory]);
  const chosenMenuTab = menuTabs(menusNow, categoriesNow).find((t) => t.id === activeMenu && t.id !== ALL_MENUS);
  const chosenMenuName = chosenMenuTab ? menuBarLabel(chosenMenuTab, { other: categoryWords('other'), nameOf }) : null;   // multilingual round 2
  const chosenCategoryName = activeCategory === 'all' ? null : ((c) => (c ? nameOf(c) : null))(categories.find((c) => c.id === activeCategory));
  // A566 (owner, 2026-10-22: "if a client has larger categories eg drinks, fast foods etc they should appear the way
  // categories used to appear so that cashiers can easily pick the menu"): with menus they are big tabs across the top
  // of the grid (MenuBar) and the chip names only the chosen category; a tap on a menu shows its items (its category and
  // any search start again). No menus: no bar, as before.
  const menuBar = useMemo(() => menuBarTabs(menusNow, categoriesNow), [menusNow, categoriesNow]);
  const pickMenu = (id: string) => { catPanel.setMenu(id); setActiveCategory('all'); setSearch(''); };
  // A578: the manager's "Show all" at the end of the menu row — only with menu.edit, only while a menu is asleep.
  // A580: amber with a key and "sell" — clearly not the grey, dashed "Later" (anyone's, view only) beside it.
  const showAllButton = canShowAllMenus && hours.anyAsleep ? (
    <button type="button" data-testid="menu-show-all" aria-pressed={showAllMenus} onClick={() => setShowAllMenus((v) => !v)}
      title={w('showAllTitle', { menu: words.menu.toLowerCase() })}
      style={{ minHeight: 40, padding: '0 12px', borderRadius: 8, cursor: 'pointer', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 600,
               border: '1px solid rgba(245,158,11,0.55)', background: showAllMenus ? 'rgba(245,158,11,0.18)' : 'var(--pos-surface, #1e293b)', color: '#f59e0b' }}>
      <span aria-hidden style={{ marginRight: 4 }}>🔑</span>{showAllMenus ? `Showing all ${words.menus.toLowerCase()} ✕` : `Show all ${words.menus.toLowerCase()} · sell`}
    </button>
  ) : undefined;
  // A580 (owner, 2026-10-23): "Later" for every staff member while a menu is closed — gone while a manager's Show all is on.
  const laterButton = hours.anyAsleep && !(showAllMenus && canShowAllMenus)
    ? <LaterButton on={laterMenus} onToggle={() => setLaterMenus((v) => !v)} label={words.menus} /> : undefined;
  const menuBarTrailing = laterButton || showAllButton ? <>{laterButton}{showAllButton}</> : undefined;
  const catChip = chosenCategoryName ?? (chosenMenuName && menuBar.length === 0 ? `${chosenMenuName} ${words.menu.toLowerCase()}` : null);
  const clearCatChip = () => { setActiveCategory('all'); if (!chosenCategoryName) catPanel.setMenu(ALL_MENUS); };

  function resumeParked(key: string) {
    const order = openOrders[key];
    if (!order) return;
    if (activeKey && cart.length > 0) {
      setOpenOrders((prev) => ({ ...prev, [activeKey]: { ...prev[activeKey], cart } }));
    }
    setActiveKey(key);
    setCart(order.cart);
  }

  function clearActiveOrder() {
    if (!sentTabGuard(activeKey)) return;   // 0.6.28: a sent order is voided, not dropped
    if (activeKey) {
      // Release pump if this was a petrol order
      const order = openOrders[activeKey];
      if (order?.pumpId) {
        setPumps(prev => prev.map(p =>
          p.id === order.pumpId ? { ...p, status: 'idle' } : p
        ));
      }
      // Remove parking session if bay
      if (order?.tableId && activeParkingSessions[order.tableId]) {
        setActiveParkingSessions(prev => {
          const next = { ...prev };
          delete next[order.tableId!];
          return next;
        });
      }
      setOpenOrders((prev) => {
        const next = { ...prev };
        delete next[activeKey];
        return next;
      });
      if (hasSlotPicker) goBackToSlotPicker();
    }
    setActiveKey(null);
    setCart([]);
  }

  // ── Print guest check / bill (before payment) ───────────────────────────────
  async function printGuestCheck() {
    // Silent, shared-format, fans to all configured full-order printers (Customer
    // Receipt / Master KOT / Dispatcher). Replaces the old iframe→window.print
    // dialog. Pre-payment bill: no payments/change yet (A246).
    const tableName = activeKey && openOrders[activeKey]?.tableName
      ? String(openOrders[activeKey].tableName) : undefined;
    try {
      const res = await printRoutedStations({
        cart,
        branchPrinters,
        business: business!,
        orderNumber: '',                 // A269: a proforma BILL carries no fiscal number
        proforma: true,
        orderType: (activeKey && openOrders[activeKey]?.orderType) || (activeKey && openOrders[activeKey]?.tableId ? 'dine_in' : 'retail'),
        cashierName: session?.staffName ?? 'Cashier',
        total: orderTotal,
        discount: totalDiscount,   // A349: the lines sum to total + discount
        tableNumber: tableName,
        footerMessage: printerSettings.footerMessage,
        comboItems,
        kitchenExclusions,
        categories,
        orderNote,   // A367
        branchName: session?.branchName,
        receiptHeader, receiptFooter, receiptPay,
        receiptLogo,
        posFeatures,                   // A530: the client's classic-receipt switches
        kinds: ['receipt'],            // A253: Print Bill is a customer proforma, not the kitchen fire
      });
      if (res.printed > 0) console.log(`[bill] printed to ${res.printed} station(s)`);
      else if (res.configured === 0) alert(ww('noFullPrinters'));
      else alert(ww('printServerDown'));
    } catch (e: any) {
      console.error('[bill] print failed:', e?.message);
      alert(ww('billPrintFailed'));
    }
  }

    // ── Send to kitchen (order-first model) ───────────────────────────────────
  const [sendingToKitchen, setSendingToKitchen] = useState(false);

  async function sendToKitchen() {
    if (!session || !activeKey || cart.length === 0) return;
    // A274: no drawer session → no sale. Same hard gate as the desktop till
    // ("No shift is open. Start a shift before selling."). Belt-and-braces with
    // the disabled Charge/Send buttons so an order can never carry shift_id:null.
    if (!currentShift) { setShiftModal('open'); return; }
    setSendingToKitchen(true);
    try {
      const order = openOrders[activeKey];
      const orderNumber = `ORD-${Date.now()}`;
      const otype = order.orderType ?? (order.tableId ? 'dine_in' : 'retail');
      const result = await posApi.post<{ orderId: string; orderNumber: string; items?: { id: string }[] }>(
        '/api/orders/open',
        {
          branch_id:    session.branchId,
          order_number: orderNumber,
          order_type:   otype,
          table_number: order.tableId ? order.tableName : null,
          covers:       order.covers,
          subtotal,
          vat_amount:   vatAmount,
          total:        orderTotal,
          items:        cart,   // each line carries its notes (A367)
          shift_id:     currentShift?.id ?? null,
          notes:        orderNote.trim() || null,   // A367
        }
      );
      // Remember the DB order id — PaymentModal will use /pay instead of creating a new order
      setSentOrderIds(prev => ({ ...prev, [activeKey]: result.orderId }));
      setSentOrderNumbers(prev => ({ ...prev, [activeKey]: result.orderNumber }));
      // 0.6.28: each line now names its order item — a sent line leaves the order only as a kitchen void.
      if (Array.isArray(result.items)) {
        setCart(prev => prev.map((it, i) => (result.items![i]?.id ? { ...it, order_item_id: result.items![i].id } : it)));
      }
      // Print KOT if printers configured
      if (branchPrinters.length > 0) {
        printRoutedStations({
          cart, branchPrinters, business: business!,
          orderNumber: result.orderNumber,
          orderType: otype,
          cashierName: session.staffName ?? 'Cashier',
          total: orderTotal,
          discount: totalDiscount,
          tableNumber: order.tableId ? order.tableName : undefined,
          comboItems, categories, kitchenExclusions,
          orderNote,   // A367
          posFeatures,   // A543/A551: kitchen_font_b — the kitchen ticket's font
          kinds: ['kitchen', 'dispatch'],   // A253: food + packing fire at send, not at pay
        }).catch(err => console.error('[KOT]', err));
      }
    } catch (err: any) {
      console.error('Send to kitchen failed:', err);
    } finally {
      setSendingToKitchen(false);
    }
  }

  // ── 0.6.28: sent lines come back only as a recorded kitchen void ─────────────
  // Owner, 2026-10-01: a sent order could be cancelled after the customer paid in cash ("the cashier pockets the
  // money"). On the web a sent order is an open order on the cloud; reducing or removing a sent line goes through
  // KitchenVoidModal → POST /api/orders/:id/kitchen-void (reason, made or not, a manager with 'kitchen_void_approval'),
  // and the kitchen gets a VOID ticket.
  const [kitchenVoid, setKitchenVoid] = useState<null | { title: string; lines: KitchenVoidLine[]; apply: (orderVoided: boolean) => void }>(null);
  const activeSentId = activeKey ? sentOrderIds[activeKey] : undefined;
  const lineAmount = (it: CartItem, q: number) => (it.quantity > 0 ? Math.round((it.lineTotal / it.quantity) * q * 100) / 100 : 0);
  const closeVoidedTab = () => {
    if (!activeKey) return;
    const key = activeKey;
    if (tabsHost && openOrders[key]?.node) void tabsHost.deleteTab(key, 'cleared');   // 3b: a fully-voided tab is cleared on the branch (audited)
    setSentOrderIds(prev => { const n = { ...prev }; delete n[key]; return n; });
    setOpenOrders(prev => { const n = { ...prev }; delete n[key]; return n; });
    setActiveKey(null);
    setCart([]);
  };
  function changeQty(index: number, delta: number) {
    const it = cart[index];
    if (delta > 0 && it && isFrozen(it.product)) return;   // A563 (and A394): not one more than the branch is known to have
    if (activeSentId && it?.order_item_id && delta < 0) {
      setKitchenVoid({ title: w('takeBack', { qty: 1, name: nameOf(it.product) }),
        lines: [{ order_item_id: it.order_item_id, name: it.product.name, qty: 1, amount: lineAmount(it, 1) }],
        apply: (gone) => (gone ? closeVoidedTab() : updateQty(index, -1)) });
      return;
    }
    updateQty(index, delta);
  }
  function removeLine(index: number) {
    const it = cart[index];
    if (activeSentId && it?.order_item_id) {
      setKitchenVoid({ title: w('removeName', { name: nameOf(it.product) }),
        lines: [{ order_item_id: it.order_item_id, name: it.product.name, qty: it.quantity, amount: lineAmount(it, it.quantity) }],
        apply: (gone) => (gone ? closeVoidedTab() : removeItem(index)) });
      return;
    }
    removeItem(index);
  }
  /** A sent tab is not dropped: its items are voided (or it is charged). Returns true when the caller may go on. */
  function sentTabGuard(key: string | null | undefined): boolean {
    if (!key || !sentOrderIds[key]) return true;
    const order = openOrders[key];
    const lines = (key === activeKey ? cart : order?.cart ?? []).filter(it => it.order_item_id);
    if (key !== activeKey || !lines.length) {
      window.alert(ww('sentCantClear'));
      return false;
    }
    setKitchenVoid({ title: 'Cancel the order',
      lines: lines.map(it => ({ order_item_id: it.order_item_id!, name: it.product.name, qty: it.quantity, amount: lineAmount(it, it.quantity) })),
      apply: () => closeVoidedTab() });
    return false;
  }
  async function submitKitchenVoid(v: { reason: string; cooked: boolean; note: string | null; pin?: string }) {
    if (!kitchenVoid || !activeSentId) return;
    const r = await posApi.post<{ ok: boolean; total: number; orderVoided: boolean; approvedBy: string | null }>(
      `/api/orders/${activeSentId}/kitchen-void`,
      { lines: kitchenVoid.lines.map(l => ({ order_item_id: l.order_item_id, qty: l.qty })), reason: v.reason,
        cooked: v.cooked, note: v.note, ...(v.pin ? { pin: v.pin } : {}) });
    // The VOID ticket — the same stations the items went to, so the kitchen stops cooking them.
    if (branchPrinters.length > 0) {
      const order = activeKey ? openOrders[activeKey] : undefined;
      const voidCart = kitchenVoid.lines.map(l => {
        const it = cart.find(c => c.order_item_id === l.order_item_id)!;
        return { ...it, quantity: l.qty, lineTotal: l.amount };
      });
      printRoutedStations({
        cart: voidCart, branchPrinters, business: business!,
        orderNumber: (activeKey ? sentOrderNumbers[activeKey] : undefined) ?? String(activeSentId).slice(0, 8),
        orderType: order?.orderType ?? (order?.tableId ? 'dine_in' : 'retail'),
        cashierName: session?.staffName ?? 'Cashier', total: kitchenVoid.lines.reduce((s, l) => s + l.amount, 0),
        tableNumber: order?.tableId ? order.tableName : undefined, comboItems, categories, kitchenExclusions,
        posFeatures,   // A543/A551: kitchen_font_b — the VOID ticket in the kitchen's own font
        kinds: ['kitchen', 'dispatch'], voided: { by: r.approvedBy ?? '', reason: voidReasonLabel(v.reason) },
      }).catch(err => console.error('[KOT void]', err));
    }
    const apply = kitchenVoid.apply;
    setKitchenVoid(null);
    apply(r.orderVoided);
  }

  // ── Transfer table ──────────────────────────────────────────────────────────
  // The open order moves to the chosen table with its lines. Owner, 2026-11-05: one the kitchen has had also moves on the
  // cloud (POST /api/orders/:id/move-table — the receipt and the tables screen read its table) and the kitchen gets what
  // it has of the order again under MOVED, with the table it left, so the food goes to the right table.
  async function transferTable() {
    const fromKey = activeKey, toKey = transferTarget;
    const target = tables.find(t => `table-${t.id}` === toKey);
    if (!fromKey || !toKey || !target) return;
    const order = openOrders[fromKey];
    const sentId = sentOrderIds[fromKey];
    const sentNumber = sentOrderNumbers[fromKey];
    const rekey = <T,>(m: Record<string, T>) => {
      if (!(fromKey in m)) return m;
      const { [fromKey]: v, ...rest } = m;
      return { ...rest, [toKey]: v };
    };
    setOpenOrders(prev => rekey({ ...prev, [fromKey]: { ...order, tableId: target.id, tableName: target.name } }));
    setSentOrderIds(rekey);
    setSentOrderNumbers(rekey);
    setActiveKey(toKey);
    setShowTransfer(false);
    setTransferTarget(null);
    if (!sentId) return;

    try {
      await posApi.post(`/api/orders/${sentId}/move-table`, { table_number: target.name });
    } catch (err: any) {
      console.error('[transfer]', err?.message);
      alert(ww('transferCloudFailed', { to: target.name, from: order.tableName ?? '' }));
    }
    const withKitchen = cart.filter(it => it.order_item_id);
    if (branchPrinters.length > 0 && withKitchen.length > 0) {
      printRoutedStations({
        cart: withKitchen, branchPrinters, business: business!,
        orderNumber: sentNumber ?? String(sentId).slice(0, 8),
        orderType: 'dine_in', cashierName: session?.staffName ?? 'Cashier',
        total: withKitchen.reduce((s, it) => s + it.lineTotal, 0),
        tableNumber: target.name, comboItems, categories, kitchenExclusions,
        posFeatures,   // A543/A551: the kitchen's own font
        kinds: ['kitchen', 'dispatch'], moved: { from: String(order.tableName ?? '') },
      }).catch(err => console.error('[KOT moved]', err));
    }
  }

  // Fire a held course to the kitchen for an already-sent order.
  async function fireCourse(course: string) {
    if (!activeKey) return;
    const orderId = sentOrderIds[activeKey];
    if (!orderId) return;
    try {
      await posApi.post(`/api/orders/${orderId}/fire-course`, { course });
      // Reflect locally: those held lines are now fired.
      setCart(prev => prev.map(it => it.course === course && it.fire_status === 'held'
        ? { ...it, fire_status: 'fired' } : it));
    } catch (err: any) {
      console.error('Fire course failed:', err);
    }
  }

  // ── Variant modal — openVariantModal, closeVariantModal, toggleVariantOption,
  //    confirmVariants are all provided by useCart hook above ─────────────────

  // ── Cart actions — all provided by useCart hook above ────────────────────
  // addToCart, addFuelToCart, updateQty, removeItem, setItemCourse,
  // toggleItemHold, minimartAddToCart, minimartUpdateQty, minimartRemoveItem
  // are all stable useCallback references from useCart().

  // ── Totals ─────────────────────────────────────────────────────────────────
  const parkingBill = getParkingBill();
  // For parking, the total is the time-based bill, not the cart subtotal
  const subtotal = isParking && parkingBill
    ? parkingBill.amount
    : cartSubtotal(cart);
  const loyaltyDiscount = loyaltyState?.discountAmount ?? 0;
  // A445: what the branch's offers take off this cart (never on a parking bill — that is time, not items).
  const offersOn = useCallback((lines: CartItem[]) => applyOffers(lines.map((i, n) => ({
    key: String(n),
    product_id: i.product?.id ?? null,
    category_id: (i.product as any)?.category_id ?? (i.product as any)?.categories?.id ?? null,
    unit_price: i.quantity > 0 ? i.lineTotal / i.quantity : 0,
    quantity: i.quantity,
  })), branchOffers, { at: offerClock, branchId: session?.branchId ?? null }), [branchOffers, offerClock, session?.branchId]);
  const offerResult = useMemo(() => isParking ? { total: 0, applied: [] as AppliedOffer[], byLine: {} } : offersOn(cart), [cart, offersOn, isParking]);
  // A619: the cart at a delivery platform's prices for the payment screen — its offers recomputed on them (never a
  // parking bill: that is time, not items).
  const platformCart = useCallback((platform: string): PlatformCart | null => {
    if (isParking) return null;
    const q = platformQuote(cart, platform, platformPricing);
    return q ? { ...q, offers: offersOn(q.lines).applied, record: platformRecord(platform, platformPricing, q.uplift) } : null;
  }, [cart, isParking, platformPricing, offersOn]);
  const autoPromoDiscount = offerResult.total;
  const promoDiscount = (discountState?.discount_amount ?? 0) + autoPromoDiscount;
  const totalDiscount = loyaltyDiscount + promoDiscount;
  const orderTotal = Math.max(0, subtotal - totalDiscount);
  // 0.6.33: free delivery — ticked by the cashier (the owner allows it), or automatic from the owner's amount (the bill).
  const activeAutoFree = activeRiderFee > 0 && autoFreeDelivery(orderTotal, freeDeliveryOver);
  const activeFree = activeRiderFee > 0
    && ((freeDeliveryAllowed && (activeKey ? openOrders[activeKey]?.deliveryFree === true : false)) || activeAutoFree);
  // A349: VAT and CTL at the business's own rates, on the bill AFTER the discount — as the till and the cloud charge it.
  // (Was a fixed 16 % on the undiscounted subtotal, with no levy: wrong on screen for a CTL business or any discount.)
  const vatRate = Number(business?.vat_rate ?? VAT_RATE);
  const ctlRate = Number(business?.ctl_rate ?? 0) || 0;
  const { vat: vatAmount, ctl: ctlAmount } = extractTaxes(orderTotal, vatRate, ctlRate);

  // A606: the customer screen (a second browser window on the customer's monitor) follows the sale over a
  // BroadcastChannel — the items (or the parking time and fee), the discounts, the total, the amount to pay, "Thank you".
  // Only these fields cross; they are cleaned on the way (lib/customerScreen.ts sanitiseDisplayState).
  const [displayThanks, setDisplayThanks] = useState<{ paid: number } | null>(null);
  useEffect(() => { if (cart.length > 0) setDisplayThanks(null); }, [cart.length]);
  const displayStage = showPayment ? 'payment' : displayThanks && cart.length === 0 ? 'thanks'
    : (cart.length > 0 || (isParking && parkingBill)) ? 'sale' : 'idle';
  const displayTable = isRestaurant && activeKey ? (openOrders[activeKey]?.tableName ?? null) : null;
  useCustomerScreenPublisher(displayStage === 'idle' ? { stage: 'idle', mode: businessMode, currency }
    : displayStage === 'thanks' ? { stage: 'thanks', mode: businessMode, currency, total: displayThanks!.paid, amountDue: displayThanks!.paid }
    : {
      stage: displayStage, mode: businessMode, currency, table: displayTable,
      lines: isParking && parkingBill
        ? [{ name: activeKey && openOrders[activeKey]?.tableName ? `Parking — ${openOrders[activeKey].tableName}` : 'Parking',
            detail: `${parkingBill.hours} hour${parkingBill.hours === 1 ? '' : 's'}`, qty: parkingBill.hours,
            unitPrice: activeKey ? openOrders[activeKey]?.ratePerHour ?? 0 : 0, lineTotal: parkingBill.amount }]
        : cart.map((i, n) => ({ name: i.product?.name, qty: i.quantity, unitPrice: i.unitPrice, lineTotal: i.lineTotal,
            unit: i.isFuel ? 'L' : ((i as any).measureUnit ?? null), discount: offerResult.byLine[String(n)] ?? 0,
            detail: [...(i.selectedVariants ?? []), ...(i.selectedModifiers ?? [])].map((o: any) => o.optionName ?? o.name).filter(Boolean).join(', ') })),
      subtotal, discount: totalDiscount, total: orderTotal, amountDue: orderTotal,
    }, customerContent);

  // A588: the business's fuel grades (sold from the pumps and the nozzles strip, never as shop tiles).
  const fuelGrades = useMemo(() => products.filter((p) => (p as any).is_fuel && p.status === 'active'), [products]);
  const fuelById = useMemo(() => new Map(fuelGrades.map((g) => [g.id, g])), [fuelGrades]);
  const gradeCategoryColour = (g: any): string | null => g?.category_color ?? g?.categories?.color ?? null;

  // ── Product filter ─────────────────────────────────────────────────────────
  const filtered = products.filter((p) => {
    const matchCat = activeCategory === 'all' || p.category_id === activeCategory;
    const matchMenu = inMenuScope(p, gridMenuScope(menuFilterScope, search));   // A537: a menu chosen = its categories only; A566: a search looks through every menu
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    // A588: fuel is never a tile — a petrol station's grades are the nozzles above the grid (FuelStrip) and the grid is its
    // forecourt shop (oil, water, snacks, car care…). Before, the grid listed ONLY the fuel: shop items only by scanning.
    const matchFuel = !(p as any).is_fuel;
    // 0.6.31: a product shown only on chosen days is on the grid those days; any day, a search finds it (and sells it).
    const matchDay = onGrid((p as any).show_days, search.trim() !== '');
    const matchStock = !hiddenOutOfStock(stockView.mode, stockView, p.id);   // A563: "Hide when out of stock"
    const matchHours = !hiddenByHours(p as any, hours)   // A578: its menu outside its hours — off the grid, All and search
      || laterPeek(p as any, hours, { menu: activeMenu, category: activeCategory, search });   // A580: Later — shown greyed in its own menu
    return p.status === 'active' && matchCat && matchMenu && matchSearch && matchFuel && matchDay && matchStock && matchHours;
  });
  // A472 (speed): the grid draws GRID_STEP tiles and GRID_STEP more as the cashier scrolls near its end — not 1,000 at
  // once. A new category or search starts again at the top. An exact hit (a product's name or barcode typed in full) is
  // the first tile, so it is on screen at once.
  const gridList = exactFirst(filtered, search, (p) => [p.name, (p as any).barcode]);
  const grid = useGridWindow(gridList.length, `${activeMenu}|${activeCategory}|${search}|${isPetrol}`);

  const currentOrderLabel = activeKey
    ? (openOrders[activeKey]?.tableName ?? w('order'))
    : w('newOrder');

  const parkedOrders = Object.entries(openOrders).filter(([, o]) => o.tableId === null && !o.pumpId);
  const minimartParkedOrders = parkedOrders.map(([key, order]) => ({
    key,
    label: order.tableName,
    itemCount: order.cart.reduce((s, i) => s + i.quantity, 0),
  }));

  const clockStr = new Date(now).toLocaleTimeString('en-KE', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const variantGroups = variantProduct ? (variantsByProduct[variantProduct.id] ?? []) : [];
  const requiredMet = variantGroups
    .filter((g) => g.required)
    .every((g) => !!selectedVariants[g.id]);

  // Derived order type for PaymentModal
  function getOrderType(): OrderType {
    if (isParking) return 'parking_session';
    if (isPetrol) return 'fuel_sale';
    const o = activeKey ? openOrders[activeKey] : null;
    if (o?.orderType) return o.orderType as OrderType; // explicit (e.g. takeaway)
    if (o?.tableId) return 'dine_in';                  // seated at a table
    return 'retail';
  }

  if (loading) return <POSLoadingSkeleton />;

  // Init failed (e.g. a licence 403). Show the real error instead of silently
  // dropping into an empty retail-mode screen.
  if (posDataError) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-slate-900 p-6 text-center text-slate-200">
        <div className="text-lg font-semibold">{ww('cantLoad')}</div>
        <div className="max-w-md text-sm text-slate-400">{posDataError}</div>
        <button
          onClick={() => reloadPOSData()}
          className="rounded-lg bg-[rgb(var(--act-strong,37_99_235))] px-4 py-2 text-sm font-medium text-[rgb(var(--act-on,255_255_255))] hover:bg-[rgb(var(--act-strong,59_130_246))]"
        >
          {w('retry')}
        </button>
      </div>
    );
  }

  return (
    <div style={s.root} data-pos-theme={posTheme}>
      {/* A547: the till's brand strip (A326) — the branch's colour, else the business's; only with themes on (usePOSData). */}
      {brandStrip && <div aria-hidden data-testid="pos-brand-strip"
        style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 3, zIndex: 60, pointerEvents: 'none', background: brandStrip }} />}
      <Toast toast={freezeToast} onDismiss={hideFreezeToast} />
      <style>{posTheme === 'light' ? `
        [data-pos-theme="light"] {
          --pos-bg: #eef2f7; --pos-panel: #ffffff; --pos-surface: #f4f7fb;
          --pos-border: #d5dae3; --pos-border-l: #eef2f7;
          --pos-text: #0f172a; --pos-text2: #334155; --pos-text3: #64748b; --pos-text4: #94a3b8;
          --pos-input: #ffffff; --pos-input-border: #d5dae3;
          --pos-card: #ffffff; --pos-modal: #ffffff;
          /* Neutral cards; status is read from the corner dot (green = free, amber = occupied), not the whole card. */
          --pos-free-bg: #ffffff;
          --pos-free-border: #e3e8ef;
          --pos-free-shadow: 0 1px 2px rgba(15,23,42,0.06),0 6px 16px rgba(15,23,42,0.08);
          --pos-free-name: #0f172a; --pos-free-sub: #64748b;
          --pos-occ-bg: #fffaf0;
          --pos-occ-border: #f3cd8e;
          --pos-occ-shadow: 0 1px 2px rgba(146,64,14,0.06),0 6px 16px rgba(146,64,14,0.10);
          --pos-occ-name: #0f172a; --pos-occ-label: #b45309;
        }
      ` : `
        [data-pos-theme="dark"] {
          /* A185: desktop-till palette — gray-950/900/800 (was slate). */
          --pos-bg: #030712; --pos-panel: #111827; --pos-surface: #1f2937;
          --pos-border: #1f2937; --pos-border-l: #111827;
          --pos-text: #ffffff; --pos-text2: #e5e7eb; --pos-text3: #9ca3af; --pos-text4: #6b7280;
          --pos-input: #1f2937; --pos-input-border: #374151;
          --pos-card: #111827; --pos-modal: #111827;
          --pos-free-bg: linear-gradient(160deg,#0d2d1a 0%,#0a2016 100%);
          --pos-free-border: rgba(34,197,94,0.35);
          --pos-free-shadow: 0 4px 0 rgba(0,0,0,0.5),0 8px 20px rgba(0,0,0,0.3),inset 0 1px 0 rgba(34,197,94,0.15);
          --pos-free-name: #f1f5f9; --pos-free-sub: #16a34a;
          --pos-occ-bg: linear-gradient(160deg,#2d1f00 0%,#231800 100%);
          --pos-occ-border: rgba(245,158,11,0.4);
          --pos-occ-shadow: 0 4px 0 rgba(0,0,0,0.5),0 8px 20px rgba(0,0,0,0.3),inset 0 1px 0 rgba(245,158,11,0.12);
          --pos-occ-name: #f1f5f9; --pos-occ-label: #f59e0b;
        }
      `}</style>
      <style>{spinCss}</style>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header style={isPhone ? { ...s.header, padding: '0 8px', gap: 8 } : s.header}>
        <div style={isPhone ? { ...s.headerLeft, minWidth: 0, flexShrink: 1 } : s.headerLeft}>
          {/* The client's logo on premium (themes) businesses — the same gated raster the customer screen wears; else the ⚡ mark. */}
          {customerContent?.brand?.logo
            ? <img src={customerContent.brand.logo} alt="" style={s.headerLogo} />
            : <span style={s.logoMark}>⚡</span>}
          <div>
            <div style={s.branchLabel}>{session?.branchName}</div>
            <div style={s.staffLabel}>{session?.staffName} · {session?.role}</div>
          </div>
          {fromDashboard && (
            <button
              onClick={() => navigate('/dashboard')}
              title={ww('backDashboardTitle')}
              data-testid="pos-back-dashboard"
              style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginLeft: 8 }}
            >
              {ww('backDashboard')}
            </button>
          )}
        </div>

        <div style={s.headerCenter}>
          {/* Held orders badge row — retail / minimart only */}
          {isRetailLike && parkedOrders.map(([key, order]) => (
            <button
              key={key}
              style={{ ...s.parkedBadge, ...(key === activeKey ? s.parkedBadgeActive : {}) }}
              onClick={() => resumeParked(key)}
              title={ww('resumeHeld')}
            >
              {order.tableName}
              <span style={s.parkedCount}>{order.cart.length}</span>
            </button>
          ))}
          {isRetailLike && (
            <button style={s.parkBtn} onClick={parkOrder} title={w('holdTitle')}>
              {ww('hold')}
            </button>
          )}
          {/* Mode badge */}
          <span style={s.modeBadge}>
            {businessMode === 'restaurant' && ww('modeRestaurant')}
            {businessMode === 'cafe' && ww('modeCafe')}
            {businessMode === 'retail' && ww('modeRetail')}
            {businessMode === 'minimart' && ww('modeMinimart')}
            {businessMode === 'parking' && ww('modeParking')}
            {businessMode === 'petrol_station' && ww('modePetrol')}
            {businessMode === 'other' && ww('modePos')}
          </span>
        </div>

        {/* On the phone the action buttons move OFF the top into the bottom nav (owner, 2026-11-09): the top keeps only the
            logo, the business name and the mode word. On desktop/web the header actions stay. */}
        {!isPhone && (
        <div style={s.headerRight}>
          <span style={s.clock}>{clockStr}</span>
          {/* Theme, the customer screen and Help moved OFF the header into the ☰ menu (owner, 2026-11-09 — the web POS
              header had too much; match the desktop app). */}
          {/* Printer settings — A490: stations.manage */}
          {canSetPrinters && (
            <button
              style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginRight: 4 }}
              onClick={() => setShowPrinterSettings(true)}
              title={w('printerSettings')}
            >🖨</button>
          )}
          {/* A606: the customer screen (a second window for the customer's monitor) now lives in the ☰ menu. */}
          {/* A607: the customer for this sale — name, phone, KRA PIN (eTIMS); typed by the cashier or the customer */}
          <button
            style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginRight: 4 }}
            onClick={() => setShowBuyer(true)} title={ww('customerForSale')} data-testid="web-sale-customer-btn"
          >{buyer ? `👤 ${buyer.label}` : `👤 ${ww('customer')}`}</button>
          {/* Menu drawer — shown only if cashier has extra permissions */}
          <button
            style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginRight: 4 }}
            onClick={() => setShowDrawer(true)}
            title={ww('menu')}
          >☰ {ww('menu')}</button>
          {/* Z-Report is no longer an any-time button — it prints when the shift is CLOSED (owner, 2026-11-09). */}
          {currentShift && (
            <>
              {/* A599: with Attendance on (premium) everyone punches on the attendance device — the PIN clock-in is hidden. */}
              {!attendanceDevice && <button
                style={{ ...s.lockBtn, background: 'transparent', color: 'rgb(var(--act-text, 16 185 129))', border: '1px solid rgb(var(--act-fill, 16 185 129))', marginRight: 4 }}
                onClick={() => setShiftModal('clockin')}
                title={ww('clockTitle')}
              >⏱ {ww('clock')}</button>}
              {/* Cash in/out and expenses are RIGHTS, OFF by default for cashiers (owner, 2026-11-09): hidden unless the
                  person holds the right (a manager does; a cashier granted shifts.cash_movements / shifts.cash_out /
                  expenses.record sees them). Keys are manager-level in the catalogue, so a plain cashier never sees them. */}
              {(hasPermission('shifts.cash_movements') || hasPermission('shifts.cash_out')) && (
                <button
                  style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginRight: 4 }}
                  onClick={() => setShiftModal('float')}
                  title={ww('cashInOutTitle')}
                >💵 {ww('float')}</button>
              )}
              {hasPermission('expenses.record') && (
                <button
                  style={{ ...s.lockBtn, background: 'transparent', color: '#64748b', border: '1px solid #334155', marginRight: 4 }}
                  onClick={() => setShiftModal('expense')}
                  title={ww('expenseTitle')}
                >🧾 {ww('expense')}</button>
              )}
              <button
                style={{ ...s.lockBtn, background: 'transparent', color: '#ef4444', border: '1px solid #ef4444', marginRight: 4 }}
                onClick={() => setShiftModal('close')}
                title={ww('endShift')}
              >🔒 {ww('endShift')}</button>
            </>
          )}
          {/* Multilingual: English ⇄ the business's second language for THIS device (nothing without one). */}
          <LanguageToggle testId="webpos-language-toggle" style={{ ...s.lockBtn, marginRight: 4 }} />
          {/* Help moved into the ☰ menu (owner, 2026-11-09). Sign out (was "Lock") takes the person back to the PIN pad. */}
          <button style={s.lockBtn} data-testid="webpos-signout" onClick={() => setShowLockConfirm(true)}>🔒 {w('signOut')}</button>
        </div>
        )}
      </header>

      {/* Phone bottom nav (owner, 2026-11-09): the cashier's actions live here, off the top (which keeps only the logo and
          the business name). Shown on the idle home — no order in progress; the order screen keeps its own bottom actions.
          Close shift and Lock till wear DISTINCT icons, not the same padlock. */}
      {isPhone && !isMinimart && !activeKey && cart.length === 0 && !cartSheet && (
        <nav style={s.bottomNav} data-testid="phone-bottom-nav">
          <button style={s.bottomNavBtn} onClick={() => setShowBuyer(true)} data-testid="bn-customer">
            <span style={s.bottomNavIcon}>👤</span>{ww('customer')}
          </button>
          {currentShift && (
            <button style={s.bottomNavBtn} onClick={() => setShiftModal('close')} data-testid="bn-close-shift">
              <span style={s.bottomNavIcon}>🧮</span>{ww('closeShift')}
            </button>
          )}
          <button style={s.bottomNavBtn} onClick={() => setShowLockConfirm(true)} data-testid="bn-lock">
            <span style={s.bottomNavIcon}>🔒</span>{ww('lock')}
          </button>
          <button style={s.bottomNavBtn} onClick={() => setShowMore(true)} data-testid="bn-more">
            <span style={s.bottomNavIcon}>⋯</span>{ww('more')}
          </button>
        </nav>
      )}
      {isPhone && showMore && (
        <div style={s.moreBackdrop} onClick={() => setShowMore(false)} data-testid="more-sheet">
          <div style={s.moreSheet} onClick={(e) => e.stopPropagation()}>
            <button style={s.moreItem} onClick={togglePosTheme}>
              <span style={s.moreIcon}>{posTheme === 'light' ? '🌙' : '☀️'}</span>{posTheme === 'light' ? ww('darkMode') : ww('lightMode')}
            </button>
            <button style={s.moreItem} onClick={() => { setShowMore(false); window.open('/help', '_blank', 'noopener'); }}>
              <span style={s.moreIcon}>❔</span>{ww('helpPlain')}
            </button>
            {currentShift && (hasPermission('shifts.cash_movements') || hasPermission('shifts.cash_out')) && (
              <button style={s.moreItem} onClick={() => { setShowMore(false); setShiftModal('float'); }}>
                <span style={s.moreIcon}>💵</span>{ww('cashInOut')}
              </button>
            )}
            {currentShift && hasPermission('expenses.record') && (
              <button style={s.moreItem} onClick={() => { setShowMore(false); setShiftModal('expense'); }}>
                <span style={s.moreIcon}>🧾</span>{ww('expense')}
              </button>
            )}
            {canSetPrinters && (
              <button style={s.moreItem} onClick={() => { setShowMore(false); setShowPrinterSettings(true); }}>
                <span style={s.moreIcon}>🖨</span>{w('printerSettings')}
              </button>
            )}
            <button style={{ ...s.moreItem, justifyContent: 'center', color: 'var(--pos-text3)' }} onClick={() => setShowMore(false)}>{w('close')}</button>
          </div>
        </div>
      )}

      {/* ── Body ───────────────────────────────────────────────────────────── */}
      <div style={isPhone && !cartSheet ? { ...s.body, paddingBottom: 'calc(76px + env(safe-area-inset-bottom, 0px))' } : s.body}>

        {/* Minimart: self-contained POS replacing both panels */}
        {isMinimart && (
          <MinimartPOS
            products={products.filter((p) => !hiddenOutOfStock(stockView.mode, stockView, p.id))}   // A563
            categories={categoriesNow}   // A578: a department outside its hours left out (a scan of its item is refused)
            menus={menusNow}
            menuHints={hours.hints}
            menuBarTrailing={menuBarTrailing}   // A580: Later + Show all
            menuLater={hours.later}
            categoryLayout={categoryLayout}   // 8n
            peekLater={(p: Product, scope: { menu: string; category: string; search: string }) => laterPeek(p as any, hours, scope)}
            outOfHours={(p: Product) => hoursRefusal(p as any, hours, hours.words, nameOf(p))}
            cart={cart}
            currency={currency}
            onAddToCart={minimartAddToCartChecked}
            scaleSettings={scaleSettings}   // A577
            onAddWeighed={(p: Product, line) => { if (!isFrozen(p)) addWeighedToCart(p, line); }}
            onUpdateQty={minimartUpdateQty}
            onRemoveItem={minimartRemoveItem}
            onClearCart={() => setCart([])}
            onCharge={() => openPayment(false)}
            onParkOrder={parkOrder}
            parkedOrders={minimartParkedOrders}
            onResumeParked={resumeParked}
            posApi={posApi}
          />
        )}

        {/* ── Left panel ─────────────────────────────────────────────────── */}
        {!isMinimart && (
        <div style={s.leftPanel}>

          {/* ════════ TABLE GRID (restaurant / café) ════════ */}
          {isRestaurant && view === 'tables' && (
            <div style={s.slotView}>
              {/* The client's logo as a faint watermark behind the tables (owner, 2026-11-09). */}
              {customerContent?.brand?.logo && <img src={customerContent.brand.logo} alt="" aria-hidden style={s.tablesBgLogo} />}
              {/* Header with Floor/Grid toggle */}
              <div style={{ ...s.slotViewHeader, marginBottom: 12, position: 'relative', zIndex: 1 }}>
                <span style={s.slotViewTitle}>{ww('selectTable')}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <button onClick={startTakeaway} style={{
                    padding: '8px 18px', borderRadius: 8, fontSize: 15, fontWeight: 700,
                    border: 'none', cursor: 'pointer',
                    // ROOT CAUSE (owner, "Takeaway is not readable" x3): --pos-accent is DEFINED NOWHERE, so this was
                    // white text on an empty background. Use the branded action fill, which always resolves (emerald fallback).
                    background: 'rgb(var(--act-fill, 16 185 129))', color: '#fff',
                  }}>
                    {ww('takeawayBtn')}
                  </button>
                  <span style={s.slotLegend}>
                    <span style={{ ...s.legendDot, background: '#22c55e' }} /> {ww('freeSlot')}
                    <span style={{ ...s.legendDot, background: '#f59e0b' }} /> {ww('occupied')}
                  </span>
                  <div style={{ display: 'flex', background: 'var(--pos-surface)', borderRadius: 8, padding: 2, gap: 2, border: '1px solid var(--pos-border)', visibility: hasLayout ? 'visible' : 'hidden' }}>
                    {[{ id: true, label: '⊞ Floor' }, { id: false, label: '▦ Grid' }].map(v => (
                      <button key={String(v.id)} onClick={() => setFloorMode(v.id)}
                        style={{
                          padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 600,
                          border: 'none', cursor: 'pointer',
                          background: floorMode === v.id ? 'rgb(var(--act-fill, 16 185 129))' : 'transparent',
                          color: floorMode === v.id ? '#fff' : 'var(--pos-text3)',
                        }}>
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {tables.length === 0 ? (
                <div style={s.emptySlots}>{ww('noTables')}</div>
              ) : floorMode && hasLayout ? (
                /* Floor plan view — only when tables carry a saved layout */
                <div style={{ overflowX: 'auto', overflowY: 'auto', flex: 1 }}>
                  <div style={{ position: 'relative', width: FLOOR_W, height: FLOOR_H, background: '#0a0f1a', borderRadius: 12, flexShrink: 0 }}>
                    {tables.map(table => {
                      const status = tableStatus(table);
                      const order  = openOrders[table.id];
                      const x      = table.pos_x ?? 40;
                      const y      = table.pos_y ?? 40;
                      const c      = zoneColor(table.zone);
                      const occ    = status === 'occupied';
                      const isCircle = table.shape === 'circle';
                      return (
                        <button key={table.id} data-testid="table-tile" data-status={status} data-name={table.name} onClick={() => onTableTap(table)} style={{
                          position: 'absolute', left: x, top: y,
                          width: TABLE_W, height: isCircle ? TABLE_W : TABLE_H,
                          borderRadius: isCircle ? '50%' : 10,
                          background: occ ? 'rgba(245,158,11,0.15)' : c.bg,
                          border: `2px solid ${occ ? '#f59e0b' : c.border}`,
                          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                          cursor: 'pointer', padding: 0, userSelect: 'none',
                          boxShadow: occ ? '0 0 0 3px rgba(245,158,11,0.2)' : 'none',
                        }}>
                          <span style={{ color: occ ? '#f59e0b' : c.text, fontSize: 22, fontWeight: 700, pointerEvents: 'none' }}>
                            {table.name}
                          </span>
                          {order && order.cart.length > 0 ? (
                            <span style={{ color: '#f59e0b', fontSize: 14, fontWeight: 600, marginTop: 5, pointerEvents: 'none' }}>
                              {order.cart.reduce((s, i) => s + i.quantity, 0)} · {timeAgo(order.openedAt, w, ww)}
                            </span>
                          ) : (
                            <span style={{ color: occ ? '#f59e0b' : c.text, fontSize: 15, opacity: 0.7, marginTop: 5, pointerEvents: 'none' }}>
                              👥{table.capacity}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Grid view */
                <div style={s.slotGrid}>
                  {tables.map((table) => {
                    const status = tableStatus(table);
                    const order = openOrders[table.id];
                    return (
                      <button key={table.id}
                        data-testid="table-tile"
                        data-status={status}
                        data-name={table.name}
                        style={{ ...s.slotCard, ...(status === 'occupied' ? s.slotOccupied : s.slotFree) }}
                        onClick={() => onTableTap(table)}
                        onMouseDown={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(3px)'; }}
                        onMouseUp={e => { (e.currentTarget as HTMLElement).style.transform = ''; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = ''; }}>
                        <span aria-hidden style={{ ...s.slotDot, background: status === 'occupied' ? '#f59e0b' : '#22c55e' }} />
                        <div style={big(s.slotName, 24)}>{table.name}</div>
                        <div style={big(s.slotSub, 16)}>👥 {table.capacity}</div>
                        {order && order.cart.length > 0 ? (
                          <div style={s.slotOrderInfo}>
                            <span style={big(s.slotItemCount, 15)}>{w('itemsN', { count: order.cart.reduce((sum, i) => sum + i.quantity, 0) })}</span>
                            <span style={big(s.slotTime, 13)}>{timeAgo(order.openedAt, w, ww)}</span>
                          </div>
                        ) : (
                          <div style={big(s.slotFreeLabel, 14)}>{status === 'occupied' ? ww('tapToView') : ww('tapToOpen')}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* ════════ BAY GRID (parking) ════════ */}
          {isParking && view === 'bays' && (
            <div style={s.slotView}>
              <div style={s.slotViewHeader}>
                <span style={s.slotViewTitle}>{ww('parkingBays')}</span>
                <span style={s.slotLegend}>
                  <span style={{ ...s.legendDot, background: '#22c55e' }} /> {ww('freeSlot')}
                  <span style={{ ...s.legendDot, background: '#f59e0b' }} /> {ww('occupied')}
                </span>
              </div>
              {tables.length === 0 ? (
                <div style={s.emptySlots}>{ww('noBays')}</div>
              ) : (
                <div style={s.slotGrid}>
                  {tables.map((bay) => {
                    const status = bayStatus(bay);
                    const session = activeParkingSessions[bay.id];
                    return (
                      <button
                        key={bay.id}
                        style={{ ...s.slotCard, ...(status === 'occupied' ? s.slotOccupied : s.slotFree) }}
                        onClick={() => onBayTap(bay)}
                      >
                        <span aria-hidden style={{ ...s.slotDot, background: status === 'occupied' ? '#f59e0b' : '#22c55e' }} />
                        <div style={s.slotName}>{bay.name}</div>
                        <div style={s.slotSub}>{ww('bay')}</div>
                        {session ? (
                          <div style={s.slotOrderInfo}>
                            <span style={s.slotItemCount}>{session.vehicle_plate || ww('noPlate')}</span>
                            <span style={s.slotTime}>{timeAgo(new Date(session.started_at).getTime(), w, ww)}</span>
                          </div>
                        ) : (
                          <div style={s.slotFreeLabel}>{ww('tapToOpen')}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ════════ PUMP GRID (petrol station) — 2026-11-04: the desktop's gauges and dispensers (@zaptill/ui) ════════ */}
          {isPetrol && view === 'pumps' && (() => {
            const tanks = tanksData(pumps);
            const colourOf = (id: string | null | undefined) => {
              const g = fuelById.get(id ?? '');
              return g ? gradeColour(g.name, gradeCategoryColour(g), fuelGrades.indexOf(g)) : '#6b7280';
            };
            return (
              <div style={s.slotView}>
                <div style={s.slotViewHeader}>
                  <span style={s.slotViewTitle}>{ww('fuelPumps')}</span>
                </div>
                {/* The gauges: a grade whose tank the cloud holds (no tank linked → no gauge, nothing made up) */}
                {tanks.grades.size > 0 && (
                  <div data-testid="fuel-gauges" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8, marginBottom: 14 }}>
                    {fuelGrades.filter((g) => tanks.grades.has(g.id)).map((g) => (
                      <GradeGauge key={g.id} name={g.name} colour={colourOf(g.id)} gauge={gradeGauge(g.id, tanks.data)} look={GAUGE_LOOK} />
                    ))}
                  </div>
                )}
                {pumps.length === 0 ? (
                  <div style={s.emptySlots}>{ww('noPumps')}</div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                    {pumps.map((pump) => {
                      const order = Object.values(openOrders).find(o => o.pumpId === pump.id);
                      const grade = fuelById.get(pump.fuel_product_id ?? '');
                      return (
                        <Dispenser key={pump.id} look={DISPENSER_LOOK} currency={currency} colour={colourOf(pump.fuel_product_id)}
                          pump={{ ...pump, fuel_product_name: grade?.name ?? null, price_per_litre: Number(grade?.base_price) || null }}
                          state={pumpCardState(pump)} onTap={() => onPumpTap(pump)}
                          extra={order && (
                            <div style={s.slotOrderInfo}>
                              <span style={big(s.slotItemCount, 15)}>{w('itemsN', { count: order.cart.reduce((sum, i) => sum + i.quantity, 0) })}</span>
                              <span style={big(s.slotTime, 13)}>{timeAgo(order.openedAt, w, ww)}</span>
                            </div>
                          )} />
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ════════ PRODUCT GRID (all modes when view = 'products') ════════ */}
          {view === 'products' && (
            <>
              {/* Back-to-slot-picker bar (restaurant / parking / petrol) */}
              {hasSlotPicker && (
                <div style={s.productTopBar}>
                  <button style={s.backToTablesBtn} onClick={goBackToSlotPicker}>
                    {isRestaurant && w('backTables')}
                    {isParking && ww('backBays')}
                    {isPetrol && ww('backPumps')}
                  </button>
                  {activeKey && openOrders[activeKey] && (
                    <span style={s.activeTablePill}>
                      {openOrders[activeKey].tableName}
                      {isRestaurant && openOrders[activeKey].covers > 1 && (
                        <span style={s.coversPill}>👥 {openOrders[activeKey].covers}</span>
                      )}
                      {isParking && openOrders[activeKey].vehiclePlate && (
                        <span style={s.coversPill}>🚗 {openOrders[activeKey].vehiclePlate}</span>
                      )}
                      {isPetrol && (
                        <span style={s.coversPill}>⛽ {openOrders[activeKey].pumpName}</span>
                      )}
                    </span>
                  )}
                </div>
              )}

              {/* A588: a petrol station's grades as nozzles — the open pump's grade first; a tap opens the fuel entry */}
              {isPetrol && (
                <FuelStrip grades={fuelGrades.map((g) => ({ ...g, category_color: gradeCategoryColour(g) }))} currency={currency}
                  firstId={pumps.find((p) => p.id === (activeKey ? openOrders[activeKey]?.pumpId : undefined))?.fuel_product_id ?? null}
                  onPick={(g) => addToCart(g as unknown as Product)} />
              )}

              {/* Barcode search hint for minimart */}
              {isMinimart && (
                <div style={s.barcodeHint}>
                  {ww('scanOrSearch')}
                </div>
              )}

              {/* Search — A537: ☰ at its left opens the category panel; the chosen category shows by it ("Burgers ✕"). */}
              <div style={{ ...s.productHeader, display: 'flex', gap: 8, alignItems: 'center', borderBottom: '1px solid var(--pos-border-l)' }}>
                <PanelToggle panel={catPanel} />
                <input
                  style={{ ...s.searchInput, flex: 1, minWidth: 0 }}
                  placeholder={isMinimart ? ww('searchOrScan') : w('searchProducts')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <CategoryChip label={catChip} onClear={clearCatChip} panel={catPanel} />
              </div>

              {/* A566: the menus as big tabs across the top of the grid (none when the business has no menus). */}
              <MenuBar tabs={menuBar} active={activeMenu} onPick={pickMenu} label={words.menus} hints={hours.hints} trailing={menuBarTrailing} greyed={hours.later} />
              {/* 8n: the branch's 'top' layout — the categories across the top, under the menus (nothing with 'panel'). */}
              <CategoryBar panel={catPanel} categories={categoriesNow} menus={menusNow} activeMenu={activeMenu}
                activeCategory={activeCategory} onCategory={setActiveCategory} label={words.categories} />

              {/* A537: the category panel (collapsed at start) beside — or, on a phone, over — the product grid. */}
              <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
              <CategoryPanel panel={catPanel} categories={categoriesNow} menus={menusNow} products={products}
                menusLabel={words.menus} allMenusLabel={words.allMenus}
                activeMenu={activeMenu} activeCategory={activeCategory}
                onMenu={catPanel.setMenu} onCategory={setActiveCategory} overlay={isPhone} menuBar={menuBar.length > 0} />

              {/* Product grid */}
              <div ref={grid.rootRef} style={s.productGrid}>
                {filtered.length === 0 ? (
                  <div style={s.emptyProducts}>{ww('noProducts')}</div>
                ) : (
                  gridList.slice(0, grid.count).map((product) => {
                    const inCart = cart.some((i) => i.product.id === product.id);
                    const cartQty = cart
                      .filter((i) => i.product.id === product.id)
                      .reduce((sum, i) => sum + i.quantity, 0);
                    const hasVariants =
                      product.has_variants && (variantsByProduct[product.id]?.length ?? 0) > 0;
                    const soldOut = showsSoldOut(stockView.mode, stockView, product.id);   // A563
                    const later = hours.later.size > 0 && itemAsleep(product as any, hours) !== null;   // A580: a closed menu's item, Later on

                    return (
                      <button
                        key={product.id}
                        data-testid="product-card"
                        className="press"
                        data-has-variants={hasVariants ? 'true' : 'false'}
                        data-sold-out={soldOut ? 'true' : undefined}
                        data-later={later ? 'true' : undefined}
                        aria-disabled={soldOut || later || undefined}
                        style={{ ...s.productCard, ...(inCart ? s.productCardActive : {}), ...(soldOut || later ? { opacity: 0.5, filter: 'grayscale(1)' } : {}) }}
                        onClick={() => addToCart(product)}
                      >
                        {/* "Later", "Sold out", "Options" — sentence case, the desktop's words too (@zaptill/ui TileBadges, 2026-11-04) */}
                        <TileBadges later={later} soldOut={soldOut} options={hasVariants} look={TILE_BADGES_LOOK} />
                        {inCart && <span key={cartQty} data-testid="cart-badge" className="animate-bump" style={s.cartBadge}>{cartQty}</span>}
                        {(product as any).is_fuel && <span style={s.fuelBadge}>⛽</span>}
                        <div style={s.productImage}>
                          {product.image_url ? (
                            <img
                              src={product.image_url}
                              alt={nameOf(product)}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
                            />
                          ) : (
                            <span style={{ fontSize: 28 }}>
                              {(product as any).is_fuel ? '⛽' : '📦'}
                            </span>
                          )}
                        </div>
                        <div style={big(s.productName, 15)}>{nameOf(product)}</div>
                        <div style={big(s.productPrice, 14)}>
                          {currency} {Number(product.base_price).toLocaleString()}
                          {(product as any).is_fuel && (
                            <span style={{ fontSize: 9, color: '#64748b' }}>/{(product as any).fuel_unit ?? 'L'}</span>
                          )}
                        </div>
                        {String((product as any).description ?? '').trim() && (
                          <span role="button" tabIndex={0} aria-label={w('about', { name: nameOf(product) })} data-testid="product-info"
                            style={s.infoBadge}
                            onClick={(e) => { e.stopPropagation(); setInfoProduct(product); }}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setInfoProduct(product); } }}>
                            ⓘ
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
                {grid.more && <div ref={grid.sentinelRef} data-testid="grid-more" aria-hidden style={{ gridColumn: '1/-1', height: 1 }} />}
              </div>
              </div>
            </>
          )}
        </div>
        )} {/* end !isMinimart left panel */}

        {/* ── Right panel — Cart ──────────────────────────────────────────── */}
        {!isMinimart && (
        <div data-testid="pos-cart" className={isPhone ? 'animate-slide-up' : undefined} style={{
          ...s.rightPanel,
          ...(hasSlotPicker && !activeKey ? { width: 0, overflow: 'hidden', borderLeft: 'none' } : {}),
          // A463: a phone shows the cart as a full-screen sheet, opened from the bottom bar.
          ...(isPhone ? { position: 'fixed', inset: 0, width: '100%', zIndex: 45, borderLeft: 'none', background: 'var(--pos-bg)',
                          display: cartSheet ? 'flex' : 'none' } : {}),
        }}>
          {isPhone && (
            <button data-testid="pos-cart-back" onClick={() => setCartSheet(false)}
              style={{ margin: '10px 14px 0', alignSelf: 'flex-start', background: 'none', border: '1px solid var(--pos-border)', borderRadius: 8,
                       padding: '6px 12px', color: 'var(--pos-text)', fontSize: 13, cursor: 'pointer' }}>← {words.backToGrid}</button>
          )}
          <div style={s.cartHeader}>
            <div>
              <div style={s.cartTitle}>{currentOrderLabel}</div>
              {isRestaurant && activeKey && openOrders[activeKey]?.covers > 1 && (
                <div style={s.cartCovers}>👥 {ww('covers', { count: openOrders[activeKey].covers })}</div>
              )}
              {isParking && activeKey && openOrders[activeKey]?.vehiclePlate && (
                <div style={s.cartCovers}>🚗 {openOrders[activeKey].vehiclePlate}</div>
              )}
              {isPetrol && activeKey && openOrders[activeKey]?.pumpName && (
                <div style={s.cartCovers}>⛽ {openOrders[activeKey].pumpName}</div>
              )}
            </div>
            {cart.length > 0 && (
              <button style={s.clearBtn} onClick={clearActiveOrder}>{w('clear')}</button>
            )}
          </div>

          {/* A264: order-type selector — shared core, top of the cart (matches desktop) */}
          {isRestaurant && activeKey && (
            <div style={{ display: 'flex', border: '1px solid #334155', borderRadius: 8, overflow: 'hidden', margin: '0 14px 10px' }}>
              {(['dine_in', 'takeaway', 'delivery'] as const).map(val => {
                const active = getOrderType() === val;
                return (
                  <button key={val} onClick={() => setActiveOrderType(val)}
                    style={{ flex: 1, padding: '8px 0', fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: active ? 'rgb(var(--act-fill, 34 197 94) / 0.12)' : '#1e293b', color: active ? 'rgb(var(--act-text, 34 197 94))' : '#cbd5e1' }}>
                    {val === 'dine_in' ? w('dineIn') : val === 'takeaway' ? w('takeaway') : w('delivery')}
                  </button>
                );
              })}
            </div>
          )}
          {/* 0.6.27: a delivery's rider (and, with the 'delivery_fee' switch, the fee the customer pays on top). */}
          {isRestaurant && activeKey && getOrderType() === 'delivery' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 14px 10px' }}>
              <input value={activeRider} onChange={e => setActiveDelivery({ rider: e.target.value })} data-testid="rider-name"
                placeholder={posFeatures.delivery_fee ? w('riderRequired') : w('riderName')} maxLength={60}
                style={{ flex: 1, background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '7px 10px', color: '#f1f5f9', fontSize: 12 }} />
              {posFeatures.delivery_fee && (
                <input type="number" min={0} inputMode="decimal" value={activeFeeText} data-testid="delivery-fee"
                  onChange={e => setActiveDelivery({ deliveryFee: e.target.value })} onWheel={e => (e.target as HTMLInputElement).blur()}
                  placeholder={w('deliveryFee')}
                  style={{ width: 110, background: '#0f172a', border: '1px solid #334155', borderRadius: 8, padding: '7px 10px', color: '#f1f5f9', fontSize: 12 }} />
              )}
              {/* 0.6.33: free delivery — the shop pays the rider the fee; the customer pays none of it. */}
              {posFeatures.delivery_fee && (freeDeliveryAllowed || activeAutoFree) && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#cbd5e1', fontSize: 12, whiteSpace: 'nowrap' }}
                  title={w('freeDeliveryTitle')}>
                  <input type="checkbox" data-testid="delivery-free" disabled={activeAutoFree}
                    checked={activeAutoFree || (activeKey ? openOrders[activeKey]?.deliveryFree === true : false)}
                    onChange={e => setActiveDelivery({ deliveryFree: e.target.checked })} />
                  {activeAutoFree && freeDeliveryOver ? w('freeDeliveryOver', { amount: freeDeliveryOver.toLocaleString() }) : w('freeDelivery')}
                </label>
              )}
            </div>
          )}
          {deliveryMsg && <p style={{ margin: '0 14px 10px', color: '#f59e0b', fontSize: 12 }} data-testid="delivery-msg">{deliveryMsg}</p>}

          {/* Slot picker hint when no active key */}
          {hasSlotPicker && !activeKey && (
            <div style={s.tableHint}>
              <span style={{ fontSize: 40, color: '#1e293b' }}>
                {isRestaurant && '🪑'}
                {isParking && '🅿️'}
                {isPetrol && '⛽'}
              </span>
              <p style={{ margin: '10px 0 0', color: '#64748b', fontSize: 13, textAlign: 'center' }}>
                {isRestaurant && ww('selectTableStart')}
                {isParking && ww('selectBayStart')}
                {isPetrol && ww('selectPumpStart')}
              </p>
            </div>
          )}

          {/* Parking time display */}
          {isParking && activeKey && parkingBill && (
            <div style={s.parkingBillBox}>
              <div style={s.parkingBillRow}>
                <span style={{ color: '#94a3b8', fontSize: 12 }}>{ww('duration')}</span>
                <span style={{ color: '#f1f5f9', fontSize: 12, fontWeight: 600 }}>
                  {ww('hrs', { count: parkingBill.hours })}
                </span>
              </div>
              <div style={s.parkingBillRow}>
                <span style={{ color: '#94a3b8', fontSize: 12 }}>{ww('rate')}</span>
                <span style={{ color: '#f1f5f9', fontSize: 12 }}>
                  {ww('perHour', { amount: fmt(openOrders[activeKey]?.ratePerHour ?? 0, currency) })}
                </span>
              </div>
            </div>
          )}

          {/* Cart items */}
          <div style={s.cartItems}>
            {cart.length === 0 && (activeKey || !hasSlotPicker) && !isParking ? (
              <div style={s.emptyCart}>{w('emptyCart')}</div>
            ) : isParking && activeKey && parkingBill ? (
              /* Parking shows a single "fee" line instead of a cart */
              <div style={s.cartItem}>
                <div style={s.cartItemInfo}>
                  <div style={s.cartItemName}>{ww('parkingFee')}</div>
                  <div style={s.cartItemPrice}>{fmt(openOrders[activeKey]?.ratePerHour ?? 0, currency)} × {ww('hrs', { count: parkingBill.hours })}</div>
                </div>
                <div style={s.cartItemTotal}>{fmt(parkingBill.amount, currency)}</div>
              </div>
            ) : (
              cart.map((item, index) => (
                <div key={index} className="animate-line-in" data-testid="cart-line">
                <div style={s.cartItem}>
                  <div style={s.cartItemInfo}>
                    <div style={big(s.cartItemName, 16)}>{nameOf(item.product)}</div>
                    {/* Sizes and add-ons as chips, as the desktop POS (@zaptill/ui LineChips, owner decision 2026-11-04) */}
                    <LineChips variants={item.selectedVariants} addOns={item.selectedModifiers} look={LINE_CHIPS_LOOK} />
                    <div style={big(s.cartItemPrice, 13)}>{fmt(item.unitPrice, currency)} {item.isFuel ? '/L' : item.measureUnit ? '/kg' : 'each'}</div>
                  </div>
                  <div style={s.cartItemControls}>
                    {item.isFuel ? (
                      <span style={s.qtyNum}>{item.quantity.toFixed(2)} L</span>
                    ) : item.measureUnit ? (
                      <span style={s.qtyNum} data-testid="weighed-qty">{formatWeight(item.quantity, item.measureUnit)}</span>
                    ) : (
                      <>
                        <button className="press" style={s.qtyBtn} onClick={() => changeQty(index, -1)}>−</button>
                        <span style={s.qtyNum}>{item.quantity}</span>
                        <button className="press" style={s.qtyBtn} onClick={() => updateQty(index, 1)}>+</button>
                      </>
                    )}
                    <button style={s.removeBtn} onClick={() => removeLine(index)}>✕</button>
                  </div>
                  <div style={big(s.cartItemTotal, 15)}>{fmt(item.lineTotal, currency)}</div>
                </div>
                {/* A367: the line's note, and the button that edits it */}
                {!item.isFuel && (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '0 0 6px 0', marginTop: -2 }}>
                    <div style={{ flex: 1, minWidth: 0 }} data-testid="line-note">
                      {noteLines(item.notes).map((l, k) => (
                        <div key={k} style={{ fontSize: 11, color: '#fcd34d', wordBreak: 'break-word' }}>{l}</div>
                      ))}
                    </div>
                    <button onClick={() => setNoteFor(index)} data-testid="line-note-btn"
                            style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, cursor: 'pointer', background: 'transparent',
                                     border: '1px solid #334155', color: '#94a3b8', flexShrink: 0 }}>
                      {item.notes ? w('editNote') : w('addNote')}
                    </button>
                  </div>
                )}
                {isRestaurant && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 0 6px 0', marginTop: -2 }}>
                    <select
                      value={item.course ?? ''}
                      onChange={e => setItemCourse(index, e.target.value)}
                      style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 6, color: '#cbd5e1', fontSize: 11, padding: '2px 6px' }}
                    >
                      <option value="">{w('noCourse')}</option>
                      {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    {item.course && (
                      <button
                        onClick={() => toggleItemHold(index)}
                        style={{
                          fontSize: 11, padding: '2px 8px', borderRadius: 6, cursor: 'pointer',
                          border: '1px solid',
                          ...(item.fire_status === 'held'
                            ? { background: 'rgba(234,179,8,0.12)', borderColor: 'rgba(234,179,8,0.4)', color: '#fbbf24' }
                            : { background: 'rgba(34,197,94,0.12)', borderColor: 'rgba(34,197,94,0.4)', color: '#22c55e' }),
                        }}
                      >
                        {item.fire_status === 'held' ? ww('heldMark') : ww('firesNowMark')}
                      </button>
                    )}
                  </div>
                )}
                </div>
              ))
            )}
          </div>

          {/* Totals */}
          {(cart.length > 0 || (isParking && activeKey && parkingBill)) && (
            <div style={s.cartFooter}>
              {/* A367: the note on the whole order */}
              {cart.length > 0 && (
                <button onClick={() => setNoteFor('order')} data-testid="order-note-btn"
                        style={{ width: '100%', textAlign: 'left', fontSize: 12, borderRadius: 8, padding: '6px 10px', marginBottom: 6,
                                 cursor: 'pointer', background: 'transparent', border: '1px dashed #334155',
                                 color: orderNote ? '#fcd34d' : '#94a3b8', whiteSpace: 'pre-line' }}>
                  {orderNote ? w('orderNote', { note: orderNote }) : w('addOrderNote')}
                </button>
              )}
              <div style={s.totalRow}>
                <span style={s.totalLabel}>{w('subtotalVat')}</span>
                <span style={s.totalValue}>{fmt(subtotal, currency)}</span>
              </div>
              <div style={s.totalRow}>
                <span style={{ ...s.totalLabel, color: '#475569' }}>{payW('inclVat', { rate: vatRate })}</span>
                <span style={{ ...s.totalValue, color: '#475569' }}>{fmt(vatAmount, currency)}</span>
              </div>
              {ctlRate > 0 && (
                <div style={s.totalRow}>
                  <span style={{ ...s.totalLabel, color: '#475569' }}>{payW('inclCtl', { rate: ctlRate })}</span>
                  <span style={{ ...s.totalValue, color: '#475569' }}>{fmt(ctlAmount, currency)}</span>
                </div>
              )}
              {offerResult.applied.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 4 }}>
                  {offerResult.applied.map(p => (
                    <div key={p.offer_id} data-testid="cart-offer" style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      background: 'rgba(234,179,8,0.08)', border: '1px solid rgba(234,179,8,0.2)',
                      borderRadius: 8, padding: '4px 10px',
                    }}>
                      <span style={{ color: '#fbbf24', fontSize: 11, fontWeight: 600 }}>{w('offer', { name: p.name })}</span>
                      <span style={{ color: '#fbbf24', fontSize: 11, fontWeight: 700 }}>-{fmt(p.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
              {totalDiscount > 0 && (
                <div style={s.totalRow}>
                  <span style={{ ...s.totalLabel, color: '#22c55e' }}>{payW('discount')}</span>
                  <span style={{ ...s.totalValue, color: '#22c55e' }}>- {fmt(totalDiscount, currency)}</span>
                </div>
              )}
              <div style={{ ...s.totalRow, borderTop: '1px solid #334155', paddingTop: 10, marginTop: 4 }}>
                <span style={{ ...s.totalLabel, color: '#f1f5f9', fontWeight: 700, fontSize: 17 }}>{w('total')}</span>
                <span style={{ ...s.totalValue, color: '#f1f5f9', fontWeight: 700, fontSize: 17 }}>{fmt(orderTotal, currency)}</span>
              </div>

              {/* ── A264: shared actions (Send to Kitchen · Hold -> Charge), same on web + desktop.
                   The web extras sit BELOW Charge so they never displace the shared core. ── */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* Fire held courses — order-first, once sent and held items remain */}
                {isRestaurant && orderMode === 'order_first' && activeKey && sentOrderIds[activeKey] && (() => {
                  const heldCourses = Array.from(new Set(
                    cart.filter(i => i.fire_status === 'held' && i.course).map(i => i.course as string)
                  ));
                  if (heldCourses.length === 0) return null;
                  return (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {heldCourses.map(c => (
                        <button key={c}
                          onClick={() => fireCourse(c)}
                          style={{ flex: '1 1 auto', padding: '8px 10px', background: 'rgba(234,179,8,0.12)', border: '1px solid rgba(234,179,8,0.4)', borderRadius: 8, color: '#fbbf24', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                          {w('fire', { course: c })}
                        </button>
                      ))}
                    </div>
                  );
                })()}
                {/* Send to Kitchen · Hold — shared core, BOTH modes. 0.6.28 ('pay_before_kitchen'): takeaway, delivery and
                    counter orders go to the kitchen when paid — no Send. */}
                {isRestaurant && cart.length > 0 && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {maySendBeforePay(posFeatures.pay_before_kitchen, getOrderType()) && <button
                      style={{ flex: 1, padding: '10px 0', background: 'rgba(234,179,8,0.10)', border: '1px solid rgba(234,179,8,0.4)', borderRadius: 8, color: '#fbbf24', fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: (sendingToKitchen || !currentShift || !!(activeKey && sentOrderIds[activeKey])) ? 0.5 : 1 }}
                      disabled={sendingToKitchen || !currentShift || !!(activeKey && sentOrderIds[activeKey])}
                      onClick={sendToKitchen}
                    >
                      {sendingToKitchen
                        ? ww('sending')
                        : activeKey && sentOrderIds[activeKey]
                          ? ww('sentToKitchen')
                          : w('sendKitchen')}
                    </button>}
                    <button
                      style={{ flex: 1, padding: '10px 0', background: 'transparent', border: '1px solid #334155', borderRadius: 8, color: '#94a3b8', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                      onClick={parkOrder}
                    >
                      {ww('hold')}
                    </button>
                  </div>
                )}
                {/* Charge — gated on an open drawer session (A274). A sale with
                    shift_id:null cannot be reconciled into any drawer, so with no
                    shift the button prompts to open one instead of selling. */}
                <button
                  data-testid="charge-button"
                  style={{ ...s.chargeBtn, opacity: currentShift ? 1 : 0.5 }}
                  disabled={!currentShift}
                  onClick={() => {
                    if (!currentShift) { setShiftModal('open'); return; }
                    openPayment(false);
                  }}
                >
                  {w('charge', { amount: fmt(orderTotal, currency) })}
                </button>
                {!currentShift && (
                  <p style={{ margin: '6px 0 0', fontSize: 11, color: '#94a3b8', textAlign: 'center' }}>
                    {ww('openShiftToSell')}
                  </p>
                )}
                {/* Web-only premium extras — below Charge. Owner, 2026-11-04: Room only for a business with rooms. */}
                {isRestaurant && cart.length > 0 && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={{ flex: 1, padding: '8px 0', background: 'transparent', border: '1px solid #334155', borderRadius: 8, color: '#94a3b8', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => { printGuestCheck(); }}>
                      🧾 {w('printBill')}
                    </button>
                    <button style={{ flex: 1, padding: '8px 0', background: 'transparent', border: '1px solid #334155', borderRadius: 8, color: '#94a3b8', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => { setTransferTarget(null); setShowTransfer(true); }}>
                      ↔ {w('transfer')}
                    </button>
                    <button style={{ flex: 1, padding: '8px 0', background: 'transparent', border: '1px solid #a78bfa', borderRadius: 8, color: '#a78bfa', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                      onClick={() => openPayment(true)}>
                      👥 {w('splitBill')}
                    </button>
                    {posFeatures.rooms && (
                      <button style={{ flex: 1, padding: '8px 0', background: 'transparent', border: '1px solid #f59e0b', borderRadius: 8, color: '#f59e0b', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                        onClick={() => { setRoomNumber(''); setRoomGuestName(''); setRoomChargeError(''); setShowRoomCharge(true); }}>
                        🏨 {ww('room')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        )} {/* end !isMinimart right panel */}
      </div> {/* end body */}

      {/* ── Covers modal (restaurant) ──────────────────────────────────────── */}
      {showCoversModal && pendingTable && (
        <div style={s.overlay} className="animate-fade-in">
          <div style={s.modal} className="animate-pop-in">
            <h3 style={s.modalTitle}>{ww('openingTable', { table: pendingTable.name })}</h3>
            <p style={s.modalSubtitle}>{ww('howManyGuests')}</p>
            <div style={s.coversRow}>
              <button style={s.coversBtn} onClick={() => setCovers((c) => Math.max(1, c - 1))}>−</button>
              <span style={s.coversNum}>{covers}</span>
              <button
                style={s.coversBtn}
                onClick={() => setCovers((c) => Math.min(pendingTable.capacity, c + 1))}
              >+</button>
            </div>
            <p style={s.coversCapacity}>{ww('maxCapacity', { count: pendingTable.capacity })}</p>
            <div style={s.modalActions}>
              <button style={s.modalCancel} onClick={() => { setShowCoversModal(false); setPendingTable(null); }}>{payW('cancel')}</button>
              <button style={s.modalConfirm} onClick={confirmCovers}>{ww('openTable')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Clear table modal — shows order summary before clearing ──────── */}
      {showClearTableModal && tableToClear && (() => {
        const order = openOrders[tableToClear.id];
        const itemCount = order?.cart.reduce((s, i) => s + i.quantity, 0) ?? 0;
        const orderTotal = order?.cart.reduce((s, i) => s + i.lineTotal, 0) ?? 0;
        const openMins = (order?.openedAt && !isNaN(order.openedAt))
          ? Math.floor((Date.now() - order.openedAt) / 60000) : 0;
        const openTime = openMins < 1 ? ww('justNow')
          : openMins < 60 ? ww('minutesShort', { count: openMins })
          : ww('hoursMinutes', { h: Math.floor(openMins / 60), m: openMins % 60 });

        return (
          <div style={s.overlay} className="animate-fade-in">
            <div className="animate-pop-in" style={{
              ...s.modal,
              maxWidth: 400, padding: 0, overflow: 'hidden',
            }}>
              {/* Header */}
              <div style={{
                padding: '18px 20px 16px',
                borderBottom: '1px solid var(--pos-border)',
                background: 'var(--pos-modal)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--pos-text)' }}>{tableToClear.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--pos-text3)', marginTop: 3 }}>
                      <span style={{ color: 'var(--pos-text2)', fontWeight: 600 }}>{ww('openFor', { time: openTime })}</span>
                      {order?.covers && order.covers > 1 && (
                        <span style={{ marginInlineStart: 10 }}>👥 {ww('covers', { count: order.covers })}</span>
                      )}
                    </div>
                  </div>
                  <button
                    style={{ background: 'var(--pos-surface)', border: '1px solid var(--pos-border)', borderRadius: 6, color: 'var(--pos-text3)', width: 26, height: 26, cursor: 'pointer', fontSize: 12 }}
                    onClick={() => { setShowClearTableModal(false); setTableToClear(null); }}
                  >✕</button>
                </div>
              </div>

              {/* Order items */}
              <div style={{ padding: '14px 20px', maxHeight: 220, overflowY: 'auto', background: 'var(--pos-modal)' }}>
                {!order || order.cart.length === 0 ? (
                  <div style={{ color: 'var(--pos-text4)', fontSize: 13, textAlign: 'center', padding: '16px 0' }}>
                    {ww('noItemsTable')}
                  </div>
                ) : (
                  <>
                    {order.cart.map((item, i) => (
                      <div key={i} style={{
                        display: 'flex', justifyContent: 'space-between',
                        padding: '7px 0', borderBottom: '1px solid var(--pos-border)',
                        fontSize: 13,
                      }}>
                        <span style={{ color: 'var(--pos-text)' }}>
                          {item.product.name}
                          <span style={{ color: 'var(--pos-text3)', marginLeft: 6 }}>×{item.quantity}</span>
                        </span>
                        <span style={{ color: 'var(--pos-text2)', fontVariantNumeric: 'tabular-nums' }}>
                          {currency} {item.lineTotal.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    ))}
                    <div style={{
                      display: 'flex', justifyContent: 'space-between',
                      padding: '10px 0 4px', fontWeight: 700, fontSize: 14,
                    }}>
                      <span style={{ color: 'var(--pos-text)' }}>{w('total')}</span>
                      <span style={{ color: '#22c55e' }}>
                        {currency} {orderTotal.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Actions */}
              <div style={{
                display: 'flex', gap: 10, padding: '14px 20px',
                borderTop: '1px solid var(--pos-border)',
                background: 'var(--pos-surface)',
              }}>
                <button
                  style={{
                    flex: 1, padding: '11px', background: 'var(--pos-panel)',
                    border: '1px solid var(--pos-border)', borderRadius: 10,
                    color: 'var(--pos-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  }}
                  onClick={() => {
                    setShowClearTableModal(false);
                    setTableToClear(null);
                    if (order) void resumeTable(tableToClear, order);   // 3b: re-claims a shared tab first (else resumes local)
                  }}
                >
                  {ww('resumeOrder')}
                </button>
                <button
                  style={{
                    flex: 1, padding: '11px', background: '#ef4444',
                    border: 'none', borderRadius: 10,
                    color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  }}
                  onClick={() => clearTable(tableToClear)}
                >
                  {ww('clearTable')}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Till stage 3b: a table held on ANOTHER till — read-only browse of its order + who holds it. Taking over an
          ACTIVELY-held tab (a manager-approved force-steal) is a flagged follow-up; a tab left idle >90s frees itself and
          this till can then open it normally. */}
      {heldTab && (() => {
        const items = Array.isArray(heldTab.cart) ? (heldTab.cart as CartItem[]) : [];
        const total = items.reduce((sum, i) => sum + (i.lineTotal ?? 0), 0);
        const holder = tabHeldBy(heldTab);
        return (
          <div style={s.overlay} className="animate-fade-in">
            <div className="animate-pop-in" style={{ ...s.modal, maxWidth: 400, padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '18px 20px 16px', borderBottom: '1px solid var(--pos-border)', background: 'var(--pos-modal)' }}>
                <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--pos-text)' }}>{heldTab.label || ww('table')}</div>
                <div style={{ fontSize: 12, color: 'var(--pos-text3)', marginTop: 3 }}>
                  {ww('heldBy', { name: holder })}
                </div>
              </div>
              <div style={{ padding: '14px 20px', maxHeight: 220, overflowY: 'auto', background: 'var(--pos-modal)' }}>
                {items.length === 0 ? (
                  <div style={{ color: 'var(--pos-text4)', fontSize: 13, textAlign: 'center', padding: '16px 0' }}>{ww('noItemsYet')}</div>
                ) : (
                  <>
                    {items.map((item, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--pos-border)', fontSize: 13 }}>
                        <span style={{ color: 'var(--pos-text)' }}>{item.product?.name}<span style={{ color: 'var(--pos-text3)', marginLeft: 6 }}>×{item.quantity}</span></span>
                        <span style={{ color: 'var(--pos-text2)', fontVariantNumeric: 'tabular-nums' }}>{currency} {(item.lineTotal ?? 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0 4px', fontWeight: 700, fontSize: 14 }}>
                      <span style={{ color: 'var(--pos-text)' }}>{w('total')}</span>
                      <span style={{ color: '#22c55e' }}>{currency} {total.toLocaleString('en-KE', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </>
                )}
              </div>
              <div style={{ padding: '12px 20px 10px', borderTop: '1px solid var(--pos-border)', background: 'var(--pos-surface)', fontSize: 12, color: 'var(--pos-text3)' }}>
                {ww('heldTabNote', { name: holder })}
              </div>
              {/* Till stage 3b (owner 2026-11-15): manager take-over. The NODE checks this PIN and tables.manage before it
                  overrides the live holder — the till only relays it. A wrong PIN / no permission comes back under the field. */}
              <div style={{ padding: '0 20px 8px', background: 'var(--pos-surface)' }}>
                <input
                  type="password" inputMode="numeric" autoComplete="off" value={takeOverPin}
                  onChange={(e) => { setTakeOverPin(e.target.value.replace(/\D/g, '')); if (takeOverErr) setTakeOverErr(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') void takeOverHeld(); }}
                  placeholder={ww('takeOverPin')}
                  disabled={takingOver}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', background: 'var(--pos-panel)', border: `1px solid ${takeOverErr ? '#ef4444' : 'var(--pos-border)'}`, borderRadius: 10, color: 'var(--pos-text)', fontSize: 15, letterSpacing: 2, textAlign: 'center' }}
                />
                {takeOverErr && <div style={{ color: '#ef4444', fontSize: 12, marginTop: 6, textAlign: 'center' }}>{takeOverErr}</div>}
              </div>
              <div style={{ display: 'flex', gap: 10, padding: '6px 20px 16px', background: 'var(--pos-surface)' }}>
                <button
                  style={{ flex: 1, padding: '11px', background: 'var(--pos-panel)', border: '1px solid var(--pos-border)', borderRadius: 10, color: 'var(--pos-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
                  onClick={closeHeld}
                >{w('close')}</button>
                <button
                  style={{ flex: 1.4, padding: '11px', background: takingOver ? 'var(--pos-panel)' : '#f59e0b', border: 'none', borderRadius: 10, color: takingOver ? 'var(--pos-text3)' : '#1a1205', fontSize: 13, fontWeight: 700, cursor: takingOver ? 'default' : 'pointer', opacity: takingOver ? 0.7 : 1 }}
                  onClick={() => void takeOverHeld()}
                  disabled={takingOver}
                >{takingOver ? ww('takingOver') : ww('takeOver')}</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Parking modal ─────────────────────────────────────────────────── */}
      {showParkingModal && pendingBay && (
        <div style={s.overlay} className="animate-fade-in">
          <div style={s.modal} className="animate-pop-in">
            <h3 style={s.modalTitle}>{ww('openBay', { bay: pendingBay.name })}</h3>
            <p style={s.modalSubtitle}>{ww('vehicleDetails')}</p>

            <div style={{ textAlign: 'left', marginBottom: 16 }}>
              <label style={s.inputLabel}>{ww('vehiclePlate')}</label>
              <input
                style={s.modalInput}
                placeholder={ww('plateEg')}
                value={vehiclePlate}
                onChange={e => setVehiclePlate(e.target.value.toUpperCase())}
              />
            </div>

            <div style={{ textAlign: 'left', marginBottom: 16 }}>
              <label style={s.inputLabel}>{ww('vehicleType')}</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {['car', 'truck', 'motorbike', 'other'].map(t => (
                  <button
                    key={t}
                    style={{
                      ...s.typeBtn,
                      ...(vehicleType === t ? s.typeBtnActive : {}),
                    }}
                    onClick={() => setVehicleType(t)}
                  >
                    {t === 'car' && '🚗'} {t === 'truck' && '🚛'} {t === 'motorbike' && '🏍'} {t === 'other' && '🚐'}
                    {ww(`vehicle_${t}` as 'vehicle_car')}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ textAlign: 'left', marginBottom: 20 }}>
              <label style={s.inputLabel}>{ww('ratePerHour', { currency })}</label>
              <input
                style={s.modalInput}
                type="number"
                min={0}
                value={ratePerHour}
                onChange={e => setRatePerHour(Number(e.target.value))}
              />
            </div>

            <div style={s.modalActions}>
              <button style={s.modalCancel} onClick={() => { setShowParkingModal(false); setPendingBay(null); }}>{payW('cancel')}</button>
              <button style={s.modalConfirm} onClick={confirmParking}>{ww('openBayBtn')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Pump modal (petrol) ───────────────────────────────────────────── */}
      {showPumpModal && pendingPump && (
        <div style={s.overlay} className="animate-fade-in">
          <div style={s.modal} className="animate-pop-in">
            <h3 style={s.modalTitle}>{pendingPump.name}</h3>
            <p style={s.modalSubtitle}>{ww('pumpNoGrade')}</p>
            <div style={s.modalActions}>
              <button style={s.modalCancel} onClick={() => { setShowPumpModal(false); setPendingPump(null); }}>{payW('cancel')}</button>
              <button style={s.modalConfirm} onClick={confirmPump}>{ww('activatePump')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── The fuel keypad (petrol) — 2026-11-04: the desktop's (@zaptill/ui FuelKeypad): amount or litres, quick amounts,
           Full tank, a number pad. The fuel line as before (addFuelToCart: litres, the amount). ── */}
      {fuelEntry && (
        <div style={s.overlay} className="animate-fade-in">
          <FuelKeypad look={KEYPAD_LOOK} currency={currency}
            title={keypadPump?.name || (activeKey && openOrders[activeKey]?.pumpName) || fuelEntry.name} grade={fuelEntry.name}
            colour={gradeColour(fuelEntry.name, gradeCategoryColour(fuelEntry), Math.max(0, fuelGrades.findIndex((g) => g.id === fuelEntry.id)))}
            price={Number(fuelEntry.base_price) || 0} unit={(fuelEntry as any).fuel_unit ?? 'L'}
            onAdd={(litres, amount) => addPumpFuel(fuelEntry, litres, amount)} onClose={closeFuelKeypad} />
        </div>
      )}

      {/* ── Variant modal ────────────────────────────────────────────────── */}
      {variantProduct && (
        <div style={s.overlay} className="animate-fade-in">
          <div className="animate-pop-in" style={{ ...s.modal, maxWidth: 420, width: '92vw' }}>
            <div style={s.variantModalHeader}>
              <div>
                <h3 style={s.modalTitle}>{nameOf(variantProduct)}</h3>
                <p style={s.variantBasePrice}>{ww('basePrice', { amount: fmt(variantProduct.base_price, currency) })}</p>
              </div>
              <button style={s.variantCloseBtn} onClick={closeVariantModal}>✕</button>
            </div>

            <div style={s.variantGroups}>
              {variantGroups.map((group) => (
                <div key={group.id} style={s.variantGroup}>
                  <div style={s.variantGroupLabel}>
                    {nameOf(group)}
                    {group.required && <span style={s.requiredBadge}>{w('required')}</span>}
                  </div>
                  <div style={s.variantOptions}>
                    {[...group.variant_options]
                      .sort((a, b) => a.sort_order - b.sort_order)
                      .map((opt) => {
                        const isSelected = selectedVariants[group.id]?.id === opt.id;
                        return (
                          <button
                            key={opt.id}
                            data-testid="variant-option"
                            data-group={group.id}
                            style={{ ...s.variantOption, ...(isSelected ? s.variantOptionSelected : {}) }}
                            onClick={() => toggleVariantOption(group, opt)}
                          >
                            <span style={s.variantOptionName}>{nameOf(opt)}</span>
                            {opt.price_adjustment !== 0 && (
                              <span style={s.variantOptionPrice}>
                                {opt.price_adjustment > 0 ? '+' : ''}
                                {fmt(opt.price_adjustment, currency)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>

            <div style={s.variantTotal}>
              <span style={s.variantTotalLabel}>{w('itemTotal')}</span>
              <span style={s.variantTotalValue}>
                {fmt(
                  Number(variantProduct.base_price) +
                    Object.values(selectedVariants).reduce((sum, opt) => sum + Number(opt.price_adjustment), 0),
                  currency
                )}
              </span>
            </div>

            <div style={s.modalActions}>
              <button style={s.modalCancel} onClick={closeVariantModal}>{payW('cancel')}</button>
              <button
                style={{ ...s.modalConfirm, opacity: requiredMet ? 1 : 0.4, cursor: requiredMet ? 'pointer' : 'not-allowed' }}
                onClick={confirmVariants}
                disabled={!requiredMet}
              >
                {w('addToOrder')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 0.6.28: sent items come back only as a recorded kitchen void. */}
      {kitchenVoid && activeSentId && (
        <KitchenVoidModal
          title={kitchenVoid.title}
          orderNumber={(activeKey ? sentOrderNumbers[activeKey] : undefined) ?? String(activeSentId).slice(0, 8)}
          lines={kitchenVoid.lines}
          needsManager={posFeatures.kitchen_void_approval}
          signedInManager={maySignedInConfirm(session as any)}
          currency={currency}
          onSubmit={submitKitchenVoid}
          onClose={() => setKitchenVoid(null)}
        />
      )}

      {/* A367: the note editor — one line, or the whole order */}
      {/* A428: an item's description, to explain it to a customer — adds nothing until "Add to order". */}
      {infoProduct && (
        <div data-testid="product-info-card" onClick={(e) => e.target === e.currentTarget && setInfoProduct(null)}
          className="animate-fade-in" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 16 }}>
          <div className="animate-pop-in" style={{ background: 'var(--pos-panel)', border: '1px solid var(--pos-border)', borderRadius: 16, width: '100%', maxWidth: 440, overflow: 'hidden' }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--pos-border)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{infoProduct.name}</div>
                <div style={{ fontSize: 13, marginTop: 2, opacity: 0.85 }}>{currency} {Number(infoProduct.base_price).toLocaleString()}</div>
              </div>
              <button onClick={() => setInfoProduct(null)} aria-label={w('close')}
                style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 18, cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: '16px 20px', maxHeight: '50vh', overflowY: 'auto', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-line' }}>
              {infoProduct.description}
              {infoProduct.has_variants && <p style={{ fontSize: 12, opacity: 0.7, marginTop: 12 }}>{w('hasChoices')}</p>}
            </div>
            <div style={{ display: 'flex', gap: 12, padding: '0 20px 20px' }}>
              <button onClick={() => setInfoProduct(null)}
                style={{ flex: 1, padding: '10px 0', borderRadius: 12, border: '1px solid var(--pos-border)', background: 'transparent', color: 'inherit', cursor: 'pointer' }}>{w('close')}</button>
              <button onClick={() => { const p = infoProduct; setInfoProduct(null); addToCart(p); }}
                style={{ flex: 1, padding: '10px 0', borderRadius: 12, border: 'none', background: 'var(--action-500, #0d9488)', color: '#0b1220', fontWeight: 700, cursor: 'pointer' }}>{w('addToOrder')}</button>
            </div>
          </div>
        </div>
      )}

      {weighFor && (
        <WeightModal product={weighFor as any} pricePerKg={Number(weighFor.base_price)} currency={currency}
          onConfirm={(line) => { const p = weighFor; setWeighFor(null); addWeighedToCart(p, line); }}
          onClose={() => setWeighFor(null)} />
      )}

      {noteFor !== null && (noteFor === 'order' || cart[noteFor]) && (
        <NoteModal
          kind={noteFor === 'order' ? 'order' : 'item'}
          food={words.food}
          title={noteFor === 'order' ? w('wholeOrder') : `${nameOf(cart[noteFor].product)} ×${cart[noteFor].quantity}`}
          initial={noteFor === 'order' ? orderNote : cart[noteFor].notes}
          picks={notePicks}
          onSave={(note) => {
            if (noteFor === 'order') setOrderNote(note); else setLineNote(noteFor, note);
            setNoteFor(null);
          }}
          onClose={() => setNoteFor(null)}
        />
      )}

      {showBuyer && (
        <Suspense fallback={null}><SaleCustomerPanel total={orderTotal} currency={currency} etimsEnabled={etimsEnabled}
          seesContacts={hasPermission('customers.contacts')} value={buyer}
          onDone={(b) => { setBuyer(b); if (b?.loyalty) setLoyaltyState(b.loyalty as LoyaltyState); setShowBuyer(false); }}
          onClose={() => setShowBuyer(false)} /></Suspense>
      )}

      {showPayment && session && (
        <PaymentModal
          cart={cart}
          total={orderTotal}
          subtotal={subtotal}
          vatAmount={vatAmount}
          currency={currency}
          business={business as any}
          branchId={session.branchId}
          branchName={session.branchName}
          receiptHeader={receiptHeader}
          receiptLogo={receiptLogo}
          receiptFooter={receiptFooter}
          receiptPay={receiptPay}
          posFeatures={posFeatures}   // A530: the client's classic-receipt switches
          orderType={getOrderType()}
          tableNumber={activeKey && openOrders[activeKey]?.tableName ? openOrders[activeKey].tableName : undefined}
          loyaltyState={loyaltyState}
          discountState={discountState}
          maxDiscountPct={maxDiscountPct}
          offers={offerResult.applied}   // A445
          customMethods={paymentMethods}
          enabledMethods={paymentMethodsEnabled}
          platformCart={platformCart}   // A619: a delivery platform's prices when it is the method
          shiftId={currentShift?.id ?? null}
          existingOrderId={activeKey ? sentOrderIds[activeKey] : undefined}
          pumpId={activeKey ? openOrders[activeKey]?.pumpId ?? null : null}
          orderNote={orderNote}
          rider={getOrderType() === 'delivery' ? (activeRider.trim() || null) : null}
          deliveryFee={activeFree ? 0 : activeRiderFee}
          deliveryFree={activeFree}   // 0.6.33
          riderFee={activeRiderFee}
          buyer={buyer}   // A607
          initialEvenSplit={paymentEvenSplit}
          onClose={() => { setShowPayment(false); setPaymentEvenSplit(false); }}
          onPaid={() => {
            refreshStockView();   // A563: this sale took its tracked items off the branch's stock
            // Free the table immediately on payment (independent of the receipt's
            // New Sale button), so a paid table never stays stuck "Occupied".
            if (activeKey) {
              if (tabsHost && openOrders[activeKey]?.node) void tabsHost.deleteTab(activeKey, 'charged');   // 3b: paid → remove the shared tab (routine, not audited)
              setOpenOrders(prev => { const n = { ...prev }; delete n[activeKey]; return n; });
            }
          }}
          onSuccess={(orderNumber) => {
            setDisplayThanks({ paid: orderTotal });   // A606: "Thank you" on the customer screen
            // In pay-first mode, print KOT now — UNLESS it was already fired via the
            // Send to Kitchen button (A264 surfaced that in pay-first too). Re-firing
            // here printed a second kitchen + dispatcher ticket, confusing the line (A268).
            if (isRestaurant && orderMode === 'pay_first' && branchPrinters.length > 0
                && !(activeKey && sentOrderIds[activeKey])) {
              printRoutedStations({
                cart, branchPrinters, business: business!,
                orderNumber,
                orderType: getOrderType(),
                cashierName: session?.staffName ?? 'Cashier',
                total: orderTotal,
                discount: totalDiscount,
                tableNumber: activeKey && openOrders[activeKey]?.tableName
                  ? openOrders[activeKey].tableName : undefined,
                comboItems, categories, kitchenExclusions,
                orderNote,   // A367
                posFeatures,   // A543/A551: kitchen_font_b — the kitchen ticket's font
                kinds: ['kitchen', 'dispatch'],   // A253: pay-first has no send step
              }).catch(err => console.error('[KOT]', err));
            }
            // Release pump on payment
            if (isPetrol && activeKey && openOrders[activeKey]?.pumpId) {
              const pumpId = openOrders[activeKey].pumpId!;
              setPumps(prev => prev.map(p => p.id === pumpId ? { ...p, status: 'idle' } : p));
            }
            // Clear parking session on payment + close it server-side
            if (isParking && activeKey && openOrders[activeKey]?.tableId) {
              const bayId    = openOrders[activeKey].tableId!;
              const psId     = openOrders[activeKey].parkingSessionId;
              // Close the session on the server (non-blocking — local state is cleared anyway)
              if (psId && !psId.startsWith('ps-')) {
                posApi.post(`/api/parking-sessions/${psId}/close`, {})
                  .catch(err => console.error('[parking] session close failed:', err));
              }
              setActiveParkingSessions(prev => {
                const next = { ...prev };
                delete next[bayId];
                return next;
              });
            }
            // Clear sent order id for this table
            if (activeKey && sentOrderIds[activeKey]) {
              setSentOrderIds(prev => {
                const next = { ...prev };
                delete next[activeKey];
                return next;
              });
            }
            setShowPayment(false);
            setCart([]);
            setDiscountState(null);
            setLoyaltyState(null);
            setBuyer(null);   // A607: the next sale starts with no customer details
            if (activeKey) {
              setOpenOrders(prev => {
                const next = { ...prev };
                delete next[activeKey];
                return next;
              });
              setActiveKey(null);
            }
            // Bug fix: do NOT call goBackToSlotPicker() here. That helper re-adds
            // openOrders[activeKey] via a stale closure, which re-occupies the table
            // that was just paid. The table was already freed above (and by onPaid);
            // simply return to the slot-picker view without re-adding it.
            setCartSheet(false);   // phone: close the full-screen cart so "New order" lands on the tables grid, not an empty cart sheet
            if (isRestaurant) setView('tables');
            else if (isParking) setView('bays');
            else if (isPetrol) setView('pumps');
          }}
        />
      )}

      {/* ── Table Transfer Modal ─────────────────────────────────────────── */}
      {showTransfer && isRestaurant && (
        <div style={s.overlay} className="animate-fade-in">
          <div className="animate-pop-in" style={{ ...s.modal, maxWidth: 420, textAlign: 'left' }}>
            <p style={{ ...s.modalTitle, textAlign: 'start', marginBottom: 4 }}>{ww('transferTable')}</p>
            <p style={{ ...s.modalSubtitle, textAlign: 'left', marginBottom: 16 }}>
              {(activeKey && openOrders[activeKey]?.tableName)
                ? ww('moveNamed', { table: openOrders[activeKey]!.tableName ?? '' })
                : ww('moveThis')}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: 8, marginBottom: 20, maxHeight: 260, overflowY: 'auto' }}>
              {tables
                .filter(t => {
                  const key = `table-${t.id}`;
                  return key !== activeKey && !openOrders[key]?.cart?.length;
                })
                .map(t => (
                  <button key={t.id}
                    onClick={() => setTransferTarget(`table-${t.id}`)}
                    style={{
                      padding: '10px 6px', borderRadius: 10, border: `2px solid ${transferTarget === `table-${t.id}` ? 'rgb(var(--act-fill, 59 130 246))' : '#334155'}`,
                      background: transferTarget === `table-${t.id}` ? 'rgb(var(--act-fill, 59 130 246) / 0.12)' : 'var(--pos-surface)',
                      color: transferTarget === `table-${t.id}` ? 'rgb(var(--act-text, 96 165 250))' : '#94a3b8',
                      fontSize: 13, fontWeight: 600, cursor: 'pointer', textAlign: 'center',
                    }}>
                    {t.name}
                    <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>👥{t.capacity}</div>
                  </button>
                ))}
            </div>
            {tables.filter(t => `table-${t.id}` !== activeKey && !openOrders[`table-${t.id}`]?.cart?.length).length === 0 && (
              <p style={{ color: '#64748b', fontSize: 13, marginBottom: 16, textAlign: 'center' }}>{ww('allOccupied')}</p>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => { setShowTransfer(false); setTransferTarget(null); }}
                style={{ flex: 1, padding: '11px 0', background: 'var(--pos-surface)', border: '1px solid var(--pos-border)', borderRadius: 10, color: 'var(--pos-text3)', fontSize: 13, cursor: 'pointer' }}>
                {payW('cancel')}
              </button>
              <button
                disabled={!transferTarget}
                onClick={() => { void transferTable(); }}
                style={{ flex: 1, padding: '11px 0', background: transferTarget ? 'rgb(var(--act-strong, 59 130 246))' : '#334155', border: 'none', borderRadius: 10, color: 'rgb(var(--act-on, 255 255 255))', fontSize: 13, fontWeight: 700, cursor: transferTarget ? 'pointer' : 'default', opacity: transferTarget ? 1 : 0.5 }}>
                {ww('transferArrow')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Split Bill by Items Modal ─────────────────────────────────────── */}

      {/* ── Room Charge Modal ─────────────────────────────────────────────── */}
      {showRoomCharge && isRestaurant && foodAreas(businessMode).roomCharge && posFeatures.rooms && (
        <div style={s.overlay} className="animate-fade-in">
          <div className="animate-pop-in" style={{ ...s.modal, maxWidth: 380, textAlign: 'left' }}>
            <p style={{ ...s.modalTitle, textAlign: 'start', marginBottom: 4 }}>{ww('postToRoomTitle')}</p>
            <p style={{ ...s.modalSubtitle, textAlign: 'left', marginBottom: 20 }}>
              {ww('roomChargeNote', { amount: fmt(orderTotal, currency) })}
            </p>
            <div style={{ marginBottom: 14 }}>
              <label style={{ ...s.inputLabel }}>{ww('roomNumber')}</label>
              <input value={roomNumber} onChange={e => setRoomNumber(e.target.value.toUpperCase())}
                placeholder="e.g. 101, 204B"
                style={{ ...s.modalInput, marginBottom: 12, letterSpacing: '0.08em', fontWeight: 700, fontSize: 15, textAlign: 'center' }} />
              <label style={{ ...s.inputLabel }}>{ww('guestName')}</label>
              <input value={roomGuestName} onChange={e => setRoomGuestName(e.target.value)}
                placeholder={ww('guestNamePh')}
                style={{ ...s.modalInput }} />
            </div>
            {roomChargeError && (
              <p style={{ color: '#fca5a5', fontSize: 12, marginBottom: 10 }}>{roomChargeError}</p>
            )}
            <div style={{ background: 'var(--pos-surface)', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                <span>{ww('itemsLabel')}</span><span>{w('itemsN', { count: cart.length })}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 700, color: '#f1f5f9' }}>
                <span>{w('total')}</span><span>{fmt(orderTotal, currency)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setShowRoomCharge(false)}
                style={{ flex: 1, padding: '11px 0', background: 'var(--pos-surface)', border: '1px solid var(--pos-border)', borderRadius: 10, color: 'var(--pos-text3)', fontSize: 13, cursor: 'pointer' }}>
                {payW('cancel')}
              </button>
              <button
                disabled={!roomNumber.trim() || roomCharging || !currentShift}
                onClick={async () => {
                  if (!roomNumber.trim() || !session) return;
                  if (!currentShift) { setShowRoomCharge(false); setShiftModal('open'); return; } // A274
                  if (roomChargeRef.current) return;   // before any await
                  roomChargeRef.current = true;
                  setRoomCharging(true); setRoomChargeError('');
                  try {
                    // Create the order. The room charge is recorded as an 'other'
                    // payment leg whose reference carries the room + guest, so it
                    // posts as a completed sale against the room.
                    const result = await posApi.post<{ orderId: string; orderNumber: string }>('/api/orders', {
                      branch_id:      session.branchId,
                      order_number:   generateOrderNumber(),
                      order_type:     'dine_in',
                      subtotal,
                      vat_amount:     vatAmount,
                      total:          orderTotal,
                      shift_id:       currentShift?.id ?? null,
                      table_id:       activeKey && openOrders[activeKey]?.tableId ? openOrders[activeKey].tableId : null,
                      items: cart.map(i => ({
                        product:           { id: i.product.id, name: i.product.name, categories: i.product.categories ?? null },
                        unitPrice:         i.unitPrice,
                        quantity:          i.quantity,
                        lineTotal:         i.lineTotal,
                        selectedVariants:  i.selectedVariants,
                        selectedModifiers: i.selectedModifiers,
                        notes:             i.notes ?? null,   // A367
                      })),
                      notes: orderNote.trim() || null,   // A367
                      payments: [{
                        method:    'other',
                        amount:    orderTotal,
                        reference: `Room ${roomNumber.trim()}${roomGuestName.trim() ? ' — ' + roomGuestName.trim() : ''}`,
                      }],
                    });
                    // Print a room charge slip
                    const slip = `ROOM CHARGE

Room: ${roomNumber}
Guest: ${roomGuestName || '—'}
Order: ${result.orderNumber}
Total: ${fmt(orderTotal, currency)}
Date: ${new Date().toLocaleString('en-KE')}

Signature: _______________`;
                    const slipHtml = `<html><head><style>body{font-family:'Courier New',monospace;font-size:12px;padding:16px;white-space:pre;}</style></head><body>${slip}</body></html>`;
                    const pf = document.createElement('iframe');
                    Object.assign(pf.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
                    document.body.appendChild(pf);
                    const pdoc = pf.contentWindow?.document;
                    if (pdoc) {
                      pdoc.open(); pdoc.write(slipHtml); pdoc.close();
                      const pwin = pf.contentWindow!;
                      const rm = () => { if (pf.parentNode) pf.parentNode.removeChild(pf); };
                      pwin.onafterprint = () => setTimeout(rm, 100);
                      setTimeout(() => { try { pwin.focus(); pwin.print(); } catch { rm(); } setTimeout(rm, 60000); }, 200);
                    }
                    // Clear order
                    setShowRoomCharge(false);
                    setCart([]);
                    setDiscountState(null);
                    setLoyaltyState(null);
                    if (activeKey) {
                      setOpenOrders(prev => { const n = { ...prev }; delete n[activeKey]; return n; });
                      setActiveKey(null);
                    }
                    if (hasSlotPicker) goBackToSlotPicker();
                  } catch (e: any) {
                    setRoomChargeError(e.message ?? ww('roomFailed'));
                  } finally {
                    setRoomCharging(false);
                    roomChargeRef.current = false;
                  }
                }}
                style={{ flex: 2, padding: '11px 0', background: roomNumber.trim() ? '#f59e0b' : '#334155', border: 'none', borderRadius: 10, color: roomNumber.trim() ? '#000' : '#64748b', fontSize: 13, fontWeight: 700, cursor: roomNumber.trim() ? 'pointer' : 'default' }}>
                {roomCharging ? ww('posting') : ww('postToRoomN', { room: roomNumber || '?' })}
              </button>
            </div>
          </div>
        </div>
      )}

            <POSDrawer isOpen={showDrawer} onClose={() => setShowDrawer(false)} currency={currency}
              posTheme={posTheme} onToggleTheme={togglePosTheme} isPhone={isPhone}
              onCustomerScreen={() => { openCustomerScreenWindow(); }}
              onHelp={() => window.open('/help', '_blank', 'noopener')} />

      {/* Z-report at shift close (owner, 2026-11-09): the ONLY way it opens now is after Close shift's "Done" — so
          dismissing it signs the cashier out and leaves (the sign-out that used to run in onShiftClosed). A608. */}
      {showZReport && (
        <ZReportModal onClose={() => { setShowZReport(false); clearCashierSession(); navigate(exitTo); }} />
      )}

      {/* A464 (owner, 2026-10-13): the bar names the open order, flashes the last item added, and charges in one tap;
          it sits clear of the iPhone home bar. */}
      {isPhone && !cartSheet && !isMinimart && (cart.length > 0 || !!activeKey) && (
        <div data-testid="pos-cart-bar" className="animate-slide-up"
          style={{ position: 'fixed', left: 10, right: 10, bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', zIndex: 44, display: 'flex',
                   borderRadius: 12, overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
                   transform: cartFlash ? 'scale(1.03)' : 'scale(1)', transition: 'transform 0.15s ease' }}>
          <button data-testid="pos-cart-open" onClick={() => setCartSheet(true)}
            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 1,
                     padding: '9px 14px', border: 'none', cursor: 'pointer', textAlign: 'left',
                     background: 'var(--pos-accent, #14b8a6)', color: '#0b1220' }}>
            <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
              🛒 {activeOrderLabel ? `${activeOrderLabel} · ` : ''}{w('itemsN', { count: cartCount })} ›
            </span>
            <span data-testid="pos-cart-last" style={{ fontSize: 11, fontWeight: 600, opacity: 0.8, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
              {cartFlash ?? ww('tapToSee')}
            </span>
          </button>
          {cart.length > 0 && (
            <button data-testid="pos-cart-charge"
              onClick={() => {
                if (!currentShift) { setShiftModal('open'); return; }
                // a delivery still missing its rider or fee: open the cart, where the message shows
                const problem = deliveryProblem(posFeatures.delivery_fee, getOrderType(), activeRider, activeFeeText);
                if (problem) { setDeliveryMsg(problem); setCartSheet(true); return; }
                openPayment(false);
              }}
              style={{ flexShrink: 0, padding: '0 16px', border: 'none', borderLeft: '1px solid rgba(11,18,32,0.25)', cursor: 'pointer',
                       fontWeight: 800, fontSize: 14, background: 'var(--pos-accent, #14b8a6)', color: '#0b1220', opacity: currentShift ? 1 : 0.6 }}>
              {w('charge', { amount: fmt(orderTotal, currency) })}
            </button>
          )}
        </div>
      )}
      {closedElsewhere && (
        <div data-testid="shift-closed-elsewhere" role="alert"
          className="animate-slide-down fixed top-4 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-3 max-w-[92vw] px-4 py-3 rounded-lg shadow-lg text-sm border bg-red-950 border-red-700 text-red-100">
          <span>{closedElsewhere}</span>
          <button onClick={() => setClosedElsewhere(null)} className="shrink-0 px-2 py-1 rounded font-medium bg-red-700 hover:bg-red-600 text-white">{w('ok')}</button>
        </div>
      )}
      {shiftModal && (
        <ShiftModal
          mode={shiftModal}
          shiftId={currentShift?.id}
          branchId={session?.branchId ?? undefined}
          currency={currency}
          onShiftOpened={(shift) => { markJoined(shift.id, session?.staffId); setCurrentShift(shift); setShiftModal(null); }}
          onShiftClosed={(shift) => {
            // Owner, 2026-11-09: the Z-report is printed ONCE the shift is closed (not an any-time button). Show the
            // printable Z-report now; signing out + leaving happens when it is dismissed (ZReportModal onClose below).
            setCurrentShift(shift);
            setShiftModal(null);
            setShowZReport(true);
          }}
          onFloatRecorded={() => setShiftModal(null)}
          mayCashIn={mayCashIn}   // A594
          onClockRecorded={() => setShiftModal(null)}
          onClose={() => {
            if (shiftModal === 'open' && !currentShift) {
              clearCashierSession();
              navigate(exitTo);   // A608
            } else {
              setShiftModal(null);
            }
          }}
        />
      )}

      {showPrinterSettings && (
        <PrinterSettingsModal
          settings={printerSettings}
          onSave={savePrinterSettings}
          onReset={resetPrinterSettings}
          onClose={() => setShowPrinterSettings(false)}
          businessName={business?.name}
        />
      )}

      {/* ── Lock confirm ──────────────────────────────────────────────────── */}
      {showLockConfirm && (
        <div style={s.overlay} className="animate-fade-in">
          <div style={s.modal} className="animate-pop-in">
            <h3 style={s.modalTitle}>{ww('lockQ')}</h3>
            <p style={s.modalSubtitle}>
              {Object.keys(openOrders).length > 0
                ? ww('openOrdersLost', { count: Object.keys(openOrders).length })
                : ww('backToPin')}
            </p>
            <div style={s.modalActions}>
              <button style={s.modalCancel} onClick={() => setShowLockConfirm(false)}>{payW('cancel')}</button>
              <button
                style={{ ...s.modalConfirm, background: '#ef4444' }}
                onClick={() => { clearCashierSession(); navigate(exitTo); }}   /* A608 */
              >{ww('lock')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const spinCss = `@keyframes spin { to { transform: rotate(360deg); } }`;

const s: Record<string, React.CSSProperties> = {
  root: {
    height: '100dvh', display: 'flex', flexDirection: 'column',   // A463: dvh — the phone's address bar no longer hides the bottom
    background: 'var(--pos-bg)',
    color: 'var(--pos-text)', overflow: 'hidden',
  },
  loadingRoot: {
    height: '100dvh', display: 'flex', flexDirection: 'column',   // A463: dvh — the phone's address bar no longer hides the bottom
    alignItems: 'center', justifyContent: 'center', background: 'var(--pos-bg)',
  },
  spinnerLg: {
    width: 36, height: 36, border: '3px solid var(--pos-border)',
    borderTopColor: 'rgb(var(--act-fill, 34 197 94))', borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  // Header — always dark for POS readability
  header: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '0 20px', height: 56, background: '#111827',
    borderBottom: '1px solid #1f2937', flexShrink: 0, gap: 16,
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 180 },
  logoMark: { fontSize: 20 },
  headerLogo: { height: 30, maxWidth: 132, objectFit: 'contain' as const, display: 'block' },
  branchLabel: { fontSize: 13, fontWeight: 700, color: '#f1f5f9', lineHeight: 1.2 },
  staffLabel: { fontSize: 11, color: '#94a3b8', lineHeight: 1.2 },
  headerCenter: {
    flex: 1, display: 'flex', alignItems: 'center',
    gap: 8, overflowX: 'auto' as const,
  },
  modeBadge: {
    padding: '3px 10px', background: 'rgba(34,197,94,0.12)',
    border: '1px solid rgba(34,197,94,0.3)', borderRadius: 20,
    color: '#4ade80', fontSize: 11, fontWeight: 600, flexShrink: 0,
  },
  parkedBadge: {
    display: 'flex', alignItems: 'center', gap: 6, padding: '4px 12px',
    background: '#334155', border: '1px solid #475569', borderRadius: 20,
    color: '#94a3b8', fontSize: 12, cursor: 'pointer', flexShrink: 0,
  },
  parkedBadgeActive: {
    background: 'rgb(var(--act-fill, 34 197 94) / 0.12)', borderColor: 'rgb(var(--act-fill, 34 197 94))', color: 'rgb(var(--act-text, 74 222 128))',
  },
  parkedCount: {
    background: '#475569', borderRadius: 10, padding: '0 5px',
    fontSize: 10, fontWeight: 700,
  },
  parkBtn: {
    padding: '4px 12px', background: 'transparent', border: '1px dashed #475569',
    borderRadius: 20, color: '#64748b', fontSize: 12, cursor: 'pointer', flexShrink: 0,
  },
  headerRight: {
    display: 'flex', alignItems: 'center', gap: 12,
    minWidth: 140, justifyContent: 'flex-end',
  },
  clock: { fontSize: 13, color: '#64748b', fontVariantNumeric: 'tabular-nums' },
  lockBtn: {
    padding: '5px 14px', background: 'rgba(239,68,68,0.1)',
    border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8,
    color: '#fca5a5', fontSize: 12, cursor: 'pointer', fontWeight: 600,
  },
  // Phone bottom nav (owner, 2026-11-09) — the cashier's actions, off the top header.
  bottomNav: {
    position: 'fixed' as const, bottom: 0, left: 0, right: 0, zIndex: 40,
    display: 'flex', background: 'var(--pos-surface)', borderTop: '1px solid var(--pos-border)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)', boxShadow: '0 -4px 16px rgba(0,0,0,0.18)',
  },
  bottomNavBtn: {
    flex: 1, display: 'flex', flexDirection: 'column' as const, alignItems: 'center', justifyContent: 'center',
    gap: 3, padding: '9px 4px', background: 'transparent', border: 'none',
    color: 'var(--pos-text2)', fontSize: 11, fontWeight: 600, cursor: 'pointer',
  },
  bottomNavIcon: { fontSize: 21, lineHeight: 1 },
  moreBackdrop: { position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 60, display: 'flex', alignItems: 'flex-end' },
  moreSheet: {
    width: '100%', background: 'var(--pos-surface)', borderTopLeftRadius: 16, borderTopRightRadius: 16,
    padding: '10px 10px calc(14px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column' as const, gap: 2,
  },
  moreItem: {
    display: 'flex', alignItems: 'center', gap: 14, padding: '14px 12px', background: 'transparent', border: 'none',
    borderRadius: 10, color: 'var(--pos-text)', fontSize: 15, fontWeight: 600, cursor: 'pointer', textAlign: 'left' as const,
  },
  moreIcon: { fontSize: 20, width: 24, textAlign: 'center' as const },
  // Body
  body: { flex: 1, display: 'flex', overflow: 'hidden' },
  leftPanel: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  // Shared slot view (tables / bays / pumps)
  slotView: { flex: 1, padding: '20px 24px', overflowY: 'auto' as const, background: 'var(--pos-bg)', position: 'relative' as const },
  // Owner, 2026-11-09 ("be creative — put the logo on the select-a-table screen"): the client's logo as a faint watermark
  // behind the tables. pointer-events:none so it never catches a tap; the header and the grid sit above it (zIndex 1).
  tablesBgLogo: {
    position: 'absolute' as const, top: '52%', left: '50%', transform: 'translate(-50%, -50%)',
    width: 'min(55%, 360px)', maxHeight: '55%', objectFit: 'contain' as const,
    opacity: 0.06, pointerEvents: 'none' as const, zIndex: 0, userSelect: 'none' as const,
  },
  slotViewHeader: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 8,
  },
  // Owner, 2026-11-09 ("Takeaway isn't readable; Free/Occupied bigger"): a readable weight/colour and +2px.
  slotViewTitle: { fontSize: 13, fontWeight: 700, color: 'var(--pos-text2)', textTransform: 'uppercase' as const, letterSpacing: '0.08em' },
  slotLegend: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600, color: 'var(--pos-text2)' },
  legendDot: { display: 'inline-block', width: 10, height: 10, borderRadius: '50%', marginRight: 4 },
  slotGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: 8, position: 'relative' as const, zIndex: 1 },
  slotCard: {
    position: 'relative' as const,
    height: 130,
    padding: '14px 10px 12px',
    borderRadius: 12,
    border: '1px solid transparent',
    cursor: 'pointer',
    textAlign: 'center' as const,
    transition: 'transform 0.1s ease, box-shadow 0.1s ease',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4,
    userSelect: 'none' as const,
  },
  slotDot: {
    position: 'absolute' as const, top: 10, right: 10, width: 10, height: 10, borderRadius: '50%',
  },
  slotFree: {
    background: 'var(--pos-free-bg)',
    border: '1px solid var(--pos-free-border)',
    boxShadow: 'var(--pos-free-shadow)',
  },
  slotOccupied: {
    background: 'var(--pos-occ-bg)',
    border: '1px solid var(--pos-occ-border)',
    boxShadow: 'var(--pos-occ-shadow)',
  },
  slotInactive: {
    background: 'var(--pos-surface)', border: '1px solid var(--pos-border)', opacity: 0.45,
    boxShadow: 'none',
  },
  slotName: { fontSize: 18, fontWeight: 800, color: 'var(--pos-text)', letterSpacing: '-0.3px' },
  slotSub: { fontSize: 13, color: 'var(--pos-text4)' },
  slotOrderInfo: { display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: 2, marginTop: 4 },
  slotItemCount: { fontSize: 12, color: '#f59e0b', fontWeight: 700 },
  slotTime: { fontSize: 10, color: 'var(--pos-text4)' },
  slotFreeLabel: { fontSize: 10, color: 'var(--pos-free-sub)', marginTop: 4, fontWeight: 500 },
  emptySlots: { color: 'var(--pos-text4)', fontSize: 13, textAlign: 'center' as const, padding: '40px 0' },
  // Product view
  barcodeHint: {
    padding: '6px 16px', fontSize: 11, color: 'var(--pos-text4)',
    background: 'rgba(34,197,94,0.05)', borderBottom: '1px solid var(--pos-border-l)',
  },
  productTopBar: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '10px 16px', borderBottom: '1px solid var(--pos-border-l)', flexShrink: 0,
    background: 'var(--pos-panel)',
  },
  backToTablesBtn: {
    background: 'transparent', border: '1px solid var(--pos-border)', borderRadius: 8,
    color: 'var(--pos-text3)', fontSize: 13, cursor: 'pointer', padding: '5px 12px',
  },
  activeTablePill: {
    display: 'flex', alignItems: 'center', gap: 8,
    background: 'rgb(var(--act-fill, 34 197 94) / 0.12)', border: '1px solid rgb(var(--act-fill, 34 197 94) / 0.4)',
    borderRadius: 20, padding: '4px 12px', fontSize: 13, color: 'rgb(var(--act-text, 74 222 128))', fontWeight: 600,
  },
  coversPill: { fontSize: 11, color: 'rgb(var(--act-text, 74 222 128))' },
  productHeader: { padding: '10px 16px 8px', flexShrink: 0, background: 'var(--pos-panel)' },
  searchInput: {
    width: '100%', background: 'var(--pos-input)', border: '1px solid var(--pos-input-border)',
    borderRadius: 8, padding: '8px 14px', color: 'var(--pos-text)', fontSize: 13,
    outline: 'none', boxSizing: 'border-box' as const,
  },
  productGrid: {
    flex: 1, overflowY: 'auto' as const, padding: 12,
    display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
    gap: 12, alignContent: 'start', background: 'var(--pos-bg)',
  },
  // A428: the ⓘ on a product with a description.
  infoBadge: {
    position: 'absolute' as const, bottom: 6, right: 6, width: 26, height: 26, borderRadius: 999,
    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
    background: 'var(--pos-bg, #0f172a)', border: '1px solid var(--pos-border)', cursor: 'pointer',
  },
  productCard: {
    position: 'relative' as const, background: 'var(--pos-panel)', border: '1px solid var(--pos-border)',
    borderRadius: 12, padding: 10, cursor: 'pointer', textAlign: 'left' as const,
    transition: 'all 0.15s ease', display: 'flex', flexDirection: 'column',
    alignItems: 'stretch', gap: 5,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  },
  productCardActive: { border: '1px solid rgb(var(--act-fill, 34 197 94) / 0.5)', background: 'rgb(var(--act-fill, 34 197 94) / 0.06)' },
  cartBadge: {
    position: 'absolute' as const, top: 6, right: 6, background: 'rgb(var(--act-fill, 34 197 94))',
    color: 'rgb(var(--act-on, 3 7 18))', fontSize: 10, fontWeight: 700, width: 18, height: 18,
    borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  variantBadge: {
    position: 'absolute' as const, top: 6, left: 6,
    background: 'rgba(168,85,247,0.2)', border: '1px solid rgba(168,85,247,0.3)',
    color: '#c084fc', fontSize: 9, fontWeight: 600, padding: '1px 5px',
    borderRadius: 6, letterSpacing: '0.3px',
  },
  fuelBadge: { position: 'absolute' as const, top: 6, left: 6, fontSize: 12 },
  productImage: {
    width: '100%', height: 76, borderRadius: 8, background: 'var(--pos-surface)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  productName: { fontSize: 12, fontWeight: 600, color: 'var(--pos-text)', lineHeight: 1.3 },
  productPrice: { fontSize: 11, color: '#22c55e', fontWeight: 600 },
  emptyProducts: {
    gridColumn: '1/-1', textAlign: 'center' as const,
    color: 'var(--pos-text4)', fontSize: 13, padding: '40px 0',
  },
  // Right panel
  rightPanel: {
    width: 320, flexShrink: 0, display: 'flex', flexDirection: 'column',
    background: 'var(--pos-panel)', borderLeft: '1px solid var(--pos-border)',
    transition: 'width 0.2s ease',
  },
  cartHeader: {
    display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
    padding: '14px 16px', borderBottom: '1px solid var(--pos-border)', flexShrink: 0,
  },
  cartTitle: { fontSize: 14, fontWeight: 700, color: 'var(--pos-text)' },
  cartCovers: { fontSize: 11, color: 'var(--pos-text3)', marginTop: 2 },
  clearBtn: { background: 'transparent', border: 'none', color: 'var(--pos-text3)', fontSize: 12, cursor: 'pointer' },
  tableHint: {
    flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', padding: 24,
  },
  parkingBillBox: {
    margin: '10px 14px 0', padding: '10px 14px',
    background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.15)',
    borderRadius: 10, flexShrink: 0,
  },
  parkingBillRow: { display: 'flex', justifyContent: 'space-between', padding: '3px 0' },
  cartItems: {
    flex: 1, overflowY: 'auto' as const, padding: '10px 14px',
    display: 'flex', flexDirection: 'column', gap: 10,
  },
  emptyCart: { textAlign: 'center' as const, color: 'var(--pos-text4)', fontSize: 13, padding: '40px 0' },
  cartItem: {
    display: 'grid', gridTemplateColumns: '1fr auto',
    gridTemplateRows: 'auto auto', gap: '2px 8px',
    paddingBottom: 10, borderBottom: '1px solid var(--pos-border)',
  },
  cartItemInfo: { gridColumn: 1 },
  cartItemName: { fontSize: 13, fontWeight: 600, color: 'var(--pos-text)' },
  chipRow:        { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 2 },
  chipVariant:    { fontSize: 11, background: 'var(--pos-surface, #1f2937)', color: '#94a3b8', padding: '1px 6px', borderRadius: 4 },
  chipAddOn:      { fontSize: 11, background: 'var(--pos-surface, #1f2937)', color: '#a78bfa', padding: '1px 6px', borderRadius: 4 },
  cartItemPrice: { fontSize: 11, color: 'var(--pos-text3)' },
  cartItemControls: {
    gridColumn: 2, gridRow: '1 / 3', display: 'flex', alignItems: 'center', gap: 4,
  },
  qtyBtn: {
    width: 24, height: 24, background: 'var(--pos-surface)', border: '1px solid var(--pos-border)',
    borderRadius: 6, color: 'var(--pos-text)', fontSize: 14, cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  qtyNum: { fontSize: 13, fontWeight: 600, color: 'var(--pos-text)', minWidth: 16, textAlign: 'center' as const },
  removeBtn: {
    width: 22, height: 22, background: 'transparent', border: 'none',
    color: 'var(--pos-text4)', fontSize: 11, cursor: 'pointer',
  },
  cartItemTotal: { gridColumn: 1, fontSize: 12, color: 'var(--pos-text3)', textAlign: 'right' as const },
  cartFooter: {
    padding: '12px 14px', borderTop: '1px solid var(--pos-border)',
    flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 6,
  },
  totalRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 13, color: 'var(--pos-text3)' },
  totalValue: { fontSize: 13, color: 'var(--pos-text3)' },
  chargeBtn: {
    width: '100%', padding: '13px 0', background: 'rgb(var(--act-fill, 34 197 94))', border: 'none',
    borderRadius: 10, color: 'rgb(var(--act-on, 15 23 42))', fontWeight: 700, fontSize: 15, cursor: 'pointer', marginTop: 6,
  },
  // Modals
  overlay: {
    position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.6)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 12,   // A463: never edge to edge
  },
  modal: {
    background: 'var(--pos-modal)', border: '1px solid var(--pos-border)', borderRadius: 16,
    padding: '24px 22px', width: '100%', maxWidth: 340, maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box',   // A463
    boxShadow: '0 24px 64px rgba(0,0,0,0.4)',
    textAlign: 'center' as const,
  },
  modalTitle: { fontSize: 18, fontWeight: 700, color: 'var(--pos-text)', margin: '0 0 6px' },
  modalSubtitle: { fontSize: 13, color: 'var(--pos-text3)', margin: '0 0 20px', lineHeight: 1.5 },
  inputLabel: { display: 'block', fontSize: 12, color: 'var(--pos-text3)', marginBottom: 6 },
  modalInput: {
    width: '100%', background: 'var(--pos-input)', border: '1px solid var(--pos-input-border)',
    borderRadius: 8, padding: '8px 12px', color: 'var(--pos-text)', fontSize: 13,
    outline: 'none', boxSizing: 'border-box' as const,
  },
  typeBtn: {
    flex: 1, padding: '6px 4px', background: 'var(--pos-surface)', border: '1px solid var(--pos-border)',
    borderRadius: 8, color: 'var(--pos-text3)', fontSize: 11, cursor: 'pointer',
  },
  typeBtnActive: {
    background: 'rgb(var(--act-fill, 59 130 246) / 0.15)', border: '1px solid rgb(var(--act-fill, 59 130 246))', color: 'rgb(var(--act-text, 96 165 250))',
  },
  coversRow: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, marginBottom: 8 },
  coversBtn: {
    width: 44, height: 44, background: 'var(--pos-surface)', border: '1px solid var(--pos-border)',
    borderRadius: 10, color: 'var(--pos-text)', fontSize: 22, cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  coversNum: { fontSize: 36, fontWeight: 700, color: 'var(--pos-text)', minWidth: 48, textAlign: 'center' as const },
  coversCapacity: { fontSize: 11, color: 'var(--pos-text4)', margin: '0 0 20px' },
  modalActions: { display: 'flex', gap: 10 },
  modalCancel: {
    flex: 1, padding: '11px 0', background: 'var(--pos-surface)', border: '1px solid var(--pos-border)',
    borderRadius: 10, color: 'var(--pos-text3)', fontWeight: 600, fontSize: 14, cursor: 'pointer',
  },
  modalConfirm: {
    flex: 1, padding: '11px 0', background: 'rgb(var(--act-strong, 59 130 246))', border: 'none',
    borderRadius: 10, color: 'rgb(var(--act-on, 255 255 255))', fontWeight: 600, fontSize: 14, cursor: 'pointer',
  },
  // Variant modal
  variantModalHeader: {
    display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4,
  },
  variantBasePrice: { fontSize: 12, color: 'var(--pos-text3)', margin: '2px 0 0' },
  variantCloseBtn: {
    background: 'transparent', border: 'none', color: 'var(--pos-text3)',
    fontSize: 16, cursor: 'pointer', padding: '0 0 0 12px', flexShrink: 0,
  },
  variantGroups: { display: 'flex', flexDirection: 'column' as const, gap: 18, margin: '20px 0' },
  variantGroup: { textAlign: 'left' as const },
  variantGroupLabel: {
    fontSize: 12, fontWeight: 700, color: 'var(--pos-text3)', textTransform: 'uppercase' as const,
    letterSpacing: '0.5px', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8,
  },
  requiredBadge: {
    fontSize: 9, fontWeight: 700, textTransform: 'uppercase' as const,
    background: 'rgba(239,68,68,0.15)', color: '#fca5a5',
    border: '1px solid rgba(239,68,68,0.25)', padding: '2px 6px', borderRadius: 4,
    letterSpacing: '0.3px',
  },
  variantOptions: { display: 'flex', flexWrap: 'wrap' as const, gap: 8 },
  variantOption: {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '7px 14px', background: 'var(--pos-surface)', border: '1px solid var(--pos-border)',
    borderRadius: 8, cursor: 'pointer', transition: 'all 0.12s ease',
  },
  variantOptionSelected: { background: 'rgb(var(--act-fill, 34 197 94) / 0.15)', border: '1px solid rgb(var(--act-fill, 34 197 94))' },
  variantOptionName: { fontSize: 13, color: 'var(--pos-text)', fontWeight: 500 },
  variantOptionPrice: { fontSize: 11, color: '#22c55e', fontWeight: 600 },
  variantTotal: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    padding: '12px 0', borderTop: '1px solid var(--pos-border)', marginBottom: 16,
  },
  variantTotalLabel: { fontSize: 13, color: 'var(--pos-text3)' },
  variantTotalValue: { fontSize: 16, fontWeight: 700, color: 'var(--pos-text)' },
};

/** How the web POS paints a cart line's chips (@zaptill/ui LineChips): its inline styles above, on its theme tokens. */
const LINE_CHIPS_LOOK: LineChipsLook = { row: { style: s.chipRow }, variant: { style: s.chipVariant }, addOn: { style: s.chipAddOn } };

/** How the web POS paints a tile's badges (@zaptill/ui TileBadges): Later / Sold out top right, Options top left. */
const TILE_BADGES_LOOK: TileBadgesLook = {
  later: { style: { ...s.variantBadge, left: 'auto', right: 6, background: '#111827', color: '#f3f4f6', fontWeight: 700, border: '1px dashed #6b7280' } },
  soldOut: { style: { ...s.variantBadge, left: 'auto', right: 6, background: '#111827', color: '#f3f4f6', fontWeight: 700 } },
  options: { style: s.variantBadge },
};
