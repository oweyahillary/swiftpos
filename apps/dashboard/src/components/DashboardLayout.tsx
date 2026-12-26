import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth }     from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useTheme }    from '../context/ThemeContext';
import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';
import { isNativeApp } from '../lib/config';   // Owner, 2026-11-22: phone-app only rules (Open POS)
import BranchSelector from './BranchSelector';
import ReleaseBadge from './ReleaseBadge';
import { useBranch } from '../context/BranchContext';
import { usePermissions } from '../context/PermissionsContext';   // A550
import { relative } from '../lib/format';
import { whenVisible } from '../lib/visiblePoll';   // A591: the badges are not asked while the tab is hidden
import CloudTrialNotice from './CloudTrialNotice';   // A569: the owner's notice in the trial's last 7 days
import { businessTerms, foodAreas, FOOD_SERVICE_TYPES, NON_FOOD_SERVICE_TYPES } from '@zaptill/core/businessTerms';   // A573
import { useBrandLook } from './ThemeLayer';   // A597: the shop's logo and colours (themes on)
import { brandBand } from '../lib/themeVars';
import { showAttendanceNav } from '../lib/attendanceView';   // A599
import CommandPalette from './CommandPalette';   // A627: global search (Cmd/Ctrl-K, or the Search button)
import MobileShell from './MobileShell';   // the Android owner-phone chrome (bottom tabs + More) — web/desktop never render it
import { NavIcon, isGroup, type NavItem, type NavGroup, type NavEntry } from './navShared';   // shared nav vocabulary (icon set + nav shape), also used by MobileShell
import { LanguageToggle, useWords } from '@zaptill/ui/i18n';   // multilingual
import { OFFICE_NAV_WORDS, navLabel } from '@zaptill/core/words/office/nav';
import { TERMS_WORDS } from '@zaptill/core/words/terms';   // multilingual phase 4: the chrome's words
import { DAILY_WHEN_WORDS } from '@zaptill/core/words/office/daily/when';   // how long ago, in the page's language

// The final rendered group label the current route belongs to (labels are
// vertical-relabelled, so this must run against the computed `nav`, not NAV).
function activeGroupLabel(nav: NavEntry[], pathname: string): string | null {
  for (const e of nav) {
    if (!isGroup(e)) continue;
    if (e.items.some(i => pathname === i.to || pathname.startsWith(i.to + '/'))) return e.label;
  }
  return null;
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const w = useWords(OFFICE_NAV_WORDS);
  return (
    <button onClick={toggleTheme}
      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-500 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
      <NavIcon name={theme === 'dark' ? 'sun' : 'moon'} className="flex-shrink-0" />
      <span>{theme === 'dark' ? w('lightMode') : w('darkMode')}</span>
    </button>
  );
}

interface Notification {
  id: string; type: string; title: string;
  message: string | null; link: string | null;
  read_at: string | null; created_at: string;
}

// NavItem / NavGroup / NavEntry / isGroup now live in ./navShared (shared with MobileShell).

// Verticals that use restaurant/café features (table service, kitchen, recipes).
// Items/groups tagged with `verticals` only show for those business types; an
// untagged entry shows for every vertical. A573: the list is lib/businessTerms.ts's (shared with the till).
const FOOD_VERTICALS: string[] = [...FOOD_SERVICE_TYPES];
// A571/A577: the barcode / price-label surfaces are a shop's — a restaurant or café never prints them. Tagging an item
// with these shows it to the shop verticals only, the mirror of FOOD_VERTICALS (and shown while the type still loads).
const SHOP_VERTICALS: string[] = [...NON_FOOD_SERVICE_TYPES];

const NAV: NavEntry[] = [
  { to: '/dashboard',          label: 'Overview',  icon: 'overview', end: true },
  // A549 · A558: Analytics (premium — the admin portal's 'analytics' switch; off, the page says so), right below Overview:
  // the owner's decisions page, not a finance tool.
  { to: '/dashboard/analytics', label: 'Analytics', icon: 'summary' },
  // A576: loss-prevention alerts — unusual voids, discounts, cash differences … for the owner and managers (never the till).
  { to: '/dashboard/watch-list', label: 'Watch list', icon: 'warning' },
  // A599: Attendance (premium — the admin portal's 'attendance' switch; OFF, the item is not there at all), punches from the
  // attendance device. Shown to the owner, partners and holders of attendance.view (showAttendanceNav).
  { to: '/dashboard/attendance', label: 'Attendance', icon: 'clock' },
  { to: '/dashboard/pos',      label: 'Open POS', icon: 'till' },   // A608: opens the web POS as the signed-in person
  // KDS moved out of Settings — it is a live operational screen, not a setting.
  { to: '/kds',                label: 'KDS',      icon: 'kds', verticals: FOOD_VERTICALS },
  { to: '/dashboard/inventory',    label: 'Inventory',   icon: 'inventory', badgeKey: 'inventory' },
  // A448: changes made on a till that clash with the cloud's — the owner decides.
  { to: '/dashboard/approvals',    label: 'Approvals',   icon: 'promotions', badgeKey: 'approvals' },
  { to: '/dashboard/reservations', label: 'Reservations', icon: 'reservations', verticals: FOOD_VERTICALS },
  {
    label: 'Menu', icon: 'menu',
    items: [
      // A537: menus (Food, Soft drinks, Alcohol, Tea …) above the categories — next to them.
      { to: '/dashboard/menus',      label: 'Menus',      icon: 'menu' },
      { to: '/dashboard/categories', label: 'Categories', icon: 'categories' },
      { to: '/dashboard/products',   label: 'Products',   icon: 'products' },
      // A571: barcode labels on any printer and any label size (in-store barcodes are generated on Products). A shop's
      // feature only — hidden from restaurants and cafés (SHOP_VERTICALS), which don't label goods.
      { to: '/dashboard/products/labels', label: 'Print labels', icon: 'products', verticals: SHOP_VERTICALS },
      { to: '/dashboard/discounts',  label: 'Discounts',  icon: 'discounts' },
      // Payment methods moved to Settings › Business › Payments (it is tender
      // configuration, not catalogue).
      // A445: Offers replaces Promotions in the menu (promotions were shown on the web POS but never charged).
      { to: '/dashboard/offers',     label: 'Offers',       icon: 'promotions' },
      { to: '/dashboard/combos',     label: 'Combo Meals',  icon: 'combos', verticals: FOOD_VERTICALS },
    ],
  },
  {
    label: 'Stock', icon: 'stock',
    items: [
      { to: '/dashboard/stock/ingredients',     label: 'Ingredients',     icon: 'ingredients', verticals: FOOD_VERTICALS },
      { to: '/dashboard/stock/purchase-orders', label: 'Purchase Orders', icon: 'purchase_orders' },
      { to: '/dashboard/stock/suppliers',       label: 'Suppliers',       icon: 'suppliers' },
      { to: '/dashboard/stock/transfers',       label: 'Transfers',       icon: 'transfers' },
      // A564: another branch's stock, and the requests between branches (the count waiting for an answer).
      { to: '/dashboard/stock/other-branches',  label: 'Other branches',  icon: 'transfers', badgeKey: 'branchRequests' },
      // A394: stock take — blind counts, reviewed before stock changes.
      { to: '/dashboard/stock/counts',          label: 'Stock Counts',    icon: 'counts' },
      // A399: wastage — spoiled, expired or damaged, with the reason and what it cost.
      { to: '/dashboard/stock/wastage',         label: 'Wastage',         icon: 'counts' },
      // A413: batches and expiry dates — what expires soon, what has expired, write it off.
      { to: '/dashboard/stock/expiry',          label: 'Expiry',          icon: 'counts' },
    ],
  },
  {
    label: 'Finance', icon: 'finance',
    items: [
      { to: '/dashboard/orders',   label: 'Orders',   icon: 'reports' },
      { to: '/dashboard/expenses', label: 'Expenses', icon: 'expenses' },
      { to: '/dashboard/reports',  label: 'Reports',  icon: 'reports' },
      // A365 (0.6.23): every cashier's shift — running, awaiting a manager, confirmed — and View for the per-method table.
      { to: '/dashboard/shift-reports', label: 'Shift Reports', icon: 'reports' },
      // Table Turnover moved out of Settings — it is a report, not configuration.
      { to: '/dashboard/turnover', label: 'Table Turnover', icon: 'turnover', verticals: FOOD_VERTICALS },
      // Under Finance rather than Settings: it is a cash-custody action, and it is
      // the only route to a drawer stranded on a terminal that has died.
      { to: '/dashboard/open-drawers', label: 'Open Drawers', icon: 'drawers' },
      // A523: every till's open day and drawers — close a day or a drawer from the web when nobody can at the till.
      { to: '/dashboard/tills-days',   label: 'POS & Days', icon: 'drawers' },
    ],
  },
  {
    label: 'Customers', icon: 'customers',
    items: [
      { to: '/dashboard/customers', label: 'Customers', icon: 'customers' },
      { to: '/dashboard/customers/credit', label: 'Credit Accounts', icon: 'credit', badgeKey: 'credit' },   // A545: sales to confirm
    ],
  },
  {
    label: 'Settings', icon: 'settings',
    items: [
      { to: '/dashboard/settings/users',    label: 'Users and access',     icon: 'staff' },
      { to: '/dashboard/settings/devices',  label: 'Devices and printers', icon: 'printers' },
      { to: '/dashboard/settings/business', label: 'Business',             icon: 'branches' },
    ],
  },
];

/**
 * A550: the keys that open each menu entry — a partner (someone on the staff with web dashboard access) sees an entry only
 * when they hold ANY of them; the owner holds '*' and sees everything, as before. An entry not listed is shown to anyone:
 * Overview (where everyone lands) and Users and access (which holds "My sign-in": their own password and sign-in code).
 * Presentation only — the cloud decides every request (requirePermission).
 */
const REPORT_KEYS = ['reports.overview', 'reports.sales', 'reports.items', 'reports.staff', 'reports.shifts', 'reports.voids',
  'reports.inventory', 'reports.fuel', 'reports.tax', 'reports.costs', 'reports.labour', 'reports.monthly_pack',
  'reports.payments', 'reports.export'];
const NAV_KEYS: Record<string, string[]> = {
  '/dashboard/pos':                   ['orders.create'],
  '/kds':                             ['stations.manage'],
  '/dashboard/inventory':             ['inventory.view'],
  '/dashboard/approvals':             ['changes.approve'],
  '/dashboard/reservations':          ['reservations.manage'],
  '/dashboard/categories':            ['products.view', 'menu.edit'],
  '/dashboard/products':              ['products.view', 'menu.edit'],
  '/dashboard/products/labels':       ['products.view', 'menu.edit', 'inventory.view'],   // A571
  '/dashboard/discounts':             ['menu.offers'],
  '/dashboard/offers':                ['menu.offers'],
  '/dashboard/combos':                ['menu.edit'],
  '/dashboard/stock/ingredients':     ['ingredients.manage', 'inventory.view'],
  '/dashboard/stock/purchase-orders': ['inventory.receive'],
  '/dashboard/stock/suppliers':       ['inventory.receive', 'payables.view', 'payables.manage'],
  '/dashboard/stock/transfers':       ['inventory.transfer'],
  '/dashboard/stock/other-branches':  ['inventory.view', 'inventory.transfer'],   // A564
  '/dashboard/stock/counts':          ['inventory.count', 'inventory.adjust'],
  '/dashboard/stock/wastage':         ['inventory.waste', 'reports.inventory'],
  '/dashboard/stock/expiry':          ['inventory.view'],
  '/dashboard/orders':                ['orders.view_all'],
  '/dashboard/expenses':              ['expenses.view', 'expenses.manage'],
  '/dashboard/reports':               REPORT_KEYS,
  '/dashboard/analytics':             ['reports.analytics'],   // A558: the cloud's own gate for every /api/analytics route (A595: its own part of reports.sales)
  '/dashboard/watch-list':            ['reports.voids'],   // A576: the cloud's own gate for /api/loss-alerts
  '/dashboard/shift-reports':         ['reports.shifts', 'shifts.confirm'],
  '/dashboard/turnover':              ['orders.view_all'],
  '/dashboard/open-drawers':          ['shifts.force_close', 'shifts.confirm'],
  '/dashboard/tills-days':            ['shifts.close_day', 'shifts.force_close'],
  '/dashboard/customers':             ['customers.view'],
  '/dashboard/customers/credit':      ['customers.credit', 'customers.view'],
  '/dashboard/settings/devices':      ['devices.view', 'devices.approve', 'stations.manage'],   // A595: seeing the POS devices
  '/dashboard/settings/business':     ['settings.business', 'settings.branches', 'settings.payments', 'settings.reversals',
    'settings.integrations', 'settings.pos', 'receipt.manage', 'tables.manage', 'etims.manage',
    'settings.tax', 'settings.sales_rules', 'settings.webhooks', 'settings.report_emails',   // A595: the parts
    'settings.pos_layout'],   // 8n: a Manager reaches Business › Branches for the branch's POS layout
};

const TYPE_ICON: Record<string, string> = {
  low_stock: 'warning', daily_summary: 'summary', loss_alert: 'warning', loss_alert_team: 'warning', default: 'bell',
};


function NavGroupItem({ group, isOpen, onToggle }: { group: NavGroup; isOpen: boolean; onToggle: () => void }) {
  const location = useLocation();
  const w = useWords(OFFICE_NAV_WORDS);   // multilingual phase 4: the label is the entry's identity; only what shows is translated
  const hasActive = group.items.some(i =>
    location.pathname === i.to || location.pathname.startsWith(i.to + '/')
  );

  return (
    <div>
      <button onClick={onToggle} aria-expanded={isOpen}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors group ${
          hasActive ? 'text-action-400' : 'text-gray-400 hover:text-white hover:bg-gray-800'
        }`}>
        <div className="flex items-center gap-3">
          <NavIcon name={group.icon} className="flex-shrink-0" />
          <span className="font-bold uppercase tracking-wider text-xs">{navLabel(group.label, w)}</span>
        </div>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none"
          className={`transition-transform duration-200 flex-shrink-0 ${isOpen ? 'rotate-180' : ''} ${
            hasActive ? 'text-action-400' : 'text-gray-600 group-hover:text-gray-400'
          }`}>
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {isOpen && (
        <div className="mt-0.5 ms-3 ps-3 border-s border-gray-800 space-y-0.5">
          {group.items.map(item => (
            <NavLink key={item.to} to={item.to} title={item.hint}
              end={item.end ?? (item.to === '/dashboard'
                || group.items.some(s => s.to !== item.to && s.to.startsWith(item.to + '/')))}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                  isActive ? 'nav-active bg-action-500/10 text-action-400' : 'text-gray-400 hover:text-white hover:bg-gray-800'
                }`
              }>
              <NavIcon name={item.icon} className="flex-shrink-0" />
              {item.sub ? (
                <span className="flex flex-col leading-tight min-w-0">
                  <span className="truncate">{navLabel(item.label, w)}</span>
                  <span className="text-[10px] text-gray-600 truncate">{item.sub}</span>
                </span>
              ) : navLabel(item.label, w)}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DashboardLayout() {
  const { signOut } = useAuth();
  const { business } = useBusiness();
  const w = useWords(OFFICE_NAV_WORDS);   // multilingual phase 4
  const ago = useWords(DAILY_WHEN_WORDS);
  // A597: the shop's own look in the chrome — its logo above its name and a band in its colours. null (themes off, or
  // nothing chosen) → exactly the header as before.
  const look = useBrandLook();
  const band = brandBand(look);
  // A605: the logo on the surface that suits it — a light logo (on a transparent background) on a dark chip, else white.
  const logoChip = look?.logoChip === 'dark' ? 'logo-chip-dark' : 'logo-chip-light';
  const { activeBranchId } = useBranch();
  const { can, isOwner, isPartner, phonePos } = usePermissions();   // A550; phonePos: Open POS on the phone app (2026-11-22)
  // A599: the business's 'attendance' flag (ZapTill's, premium) — read once per business; until it is known, off (hidden).
  const [attendanceOn, setAttendanceOn] = useState(false);
  // The owner's "Online (web) POS" toggle (Settings › POS options, default ON). Off → the "Open POS" menu item is hidden
  // here and on the owner phone; the DESKTOP POS is a separate app and is never affected by this.
  const [webPosOn, setWebPosOn] = useState(true);
  useEffect(() => {
    let live = true;
    setAttendanceOn(false);
    setWebPosOn(true);
    if (business?.id) api.get<Record<string, boolean>>('/api/flags').then((f) => { if (live) { setAttendanceOn(f?.attendance === true); setWebPosOn(f?.web_pos !== false); } }).catch(() => {});
    return () => { live = false; };
  }, [business?.id]);
  const mayOpen = (to: string): boolean => {
    const path = to.split('?')[0];
    if (path === '/dashboard/attendance') return showAttendanceNav({ flagOn: attendanceOn, isOwner, isPartner, can });
    if (path === '/dashboard/pos') {
      if (!webPosOn) return false;   // the owner turned the online (web) POS off for the business — Settings › POS options
      // Owner, 2026-11-22: in the Android phone app, hide "Open POS" for the roles the owner did not choose (owner and
      // senior management by default). The browser dashboard and the desktop POS are unaffected.
      if (isNativeApp() && !phonePos) return false;
    }
    const keys = NAV_KEYS[path];
    return !keys || keys.some((k) => can(k));
  };

  // Tailor the menu to the business vertical: drop restaurant-only entries
  // (Reservations, Combo Meals, Ingredients, Table Turnover, KDS) for petrol /
  // retail / parking / minimart, and relabel the "Menu" group as "Catalogue"
  // where "Menu" reads as restaurant jargon. Empty groups are dropped. The
  // Settings group is now static (three sections resolve their own vertical
  // specifics internally), so no dynamic rebuild is needed here (A133).
  const vertical = business?.type ?? '';
  const known = vertical !== '';
  const allowed = (v?: string[]) => !v || !known || v.includes(vertical);
  // A573: the words (Menus / Departments / Groups, Catalogue, Stock …) and the food-service areas from ONE helper.
  const words = businessTerms(vertical);
  // Multilingual phase 4: the same terms in the user's language, for what is only SHOWN (the Menus hint's examples);
  // `words` stays English — the menu's labels are its entries' identity and are translated as they are drawn.
  const shownTerms = businessTerms(vertical, useWords(TERMS_WORDS));
  const isFood = foodAreas(vertical).kds;

  // Restaurant-friendly item relabels (food verticals only). Retail keeps the
  // generic terms (Products, Categories) that a minimart owner expects.
  const foodItemLabel: Record<string, string> = {
    '/dashboard/products':   'Menu Items',
    '/dashboard/categories': 'Menu Sections',
    '/dashboard/promotions': 'Specials',
    '/dashboard/offers': 'Offers',
    '/dashboard/approvals': 'Approvals',
    '/dashboard/combos':     'Set Meals',
    '/dashboard/inventory':  'Bar & Packaged Stock',
  };
  // Tooltips to disambiguate the easily-confused items (users can hover; a full
  // manual can expand on these later).
  const hintFor = (to: string): string | undefined => {
    switch (to) {
      case '/dashboard/products':          return w('hintProducts');
      case '/dashboard/menus':             return w('hintMenus', { examples: shownTerms.menuExamples.join(', ') });
      case '/dashboard/categories':        return isFood ? w('hintCategoriesFood') : w('hintCategoriesShop');
      case '/dashboard/stock/ingredients': return w('hintIngredients');
      case '/dashboard/stock/counts':      return w('hintCounts');
      case '/dashboard/stock/wastage':     return w('hintWastage');
      case '/dashboard/stock/expiry':      return w('hintExpiry');
      case '/dashboard/stock/other-branches': return w('hintOtherBranches');
      case '/dashboard/inventory':         return isFood ? w('hintInventoryFood') : w('hintInventoryShop');
      default: return undefined;
    }
  };
  // Short, always-visible sub-labels for the three genuinely-confusable items
  // (works on touch, unlike the hover tooltip). Kept to a couple of words.
  const subFor = (to: string): string | undefined => {
    switch (to) {
      case '/dashboard/products':          return isFood ? w('subWhatYouSell') : undefined;
      case '/dashboard/stock/ingredients': return w('subRawMaterials');
      case '/dashboard/inventory':         return isFood ? w('subPackagedGoods') : undefined;
      default: return undefined;
    }
  };
  const relabel = (it: NavItem): NavItem => {
    // A573: Menus is a restaurant's word — a shop has Departments, anything else Groups (the same page, A537).
    const label = it.to === '/dashboard/menus' ? words.menus : isFood && foodItemLabel[it.to] ? foodItemLabel[it.to] : it.label;
    const out: NavItem = { ...it, label };
    const hint = hintFor(it.to); if (hint) out.hint = hint;
    const sub  = subFor(it.to);  if (sub)  out.sub  = sub;
    return out;
  };
  // For food verticals the product-stock page moves out of the top level and into
  // the Inventory group as packaged goods (bottled drinks etc.), so a restaurant
  // has ONE inventory section: ingredients + packaged goods.
  const packagedStockItem: NavItem = {
    to: '/dashboard/inventory', label: 'Bar & Packaged Stock', icon: 'packaged', badgeKey: 'inventory',
  };

  const nav: NavEntry[] = NAV
    // Food: drop the top-level Inventory tab (folded into the Inventory group below).
    .filter(e => !(isFood && !isGroup(e) && e.to === '/dashboard/inventory'))
    .map(e => {
      if (!isGroup(e)) {
        const item = allowed(e.verticals) ? relabel(e) : e;
        // KDS is a standalone full-screen page keyed by branch; without a
        // branch_id it shows "Missing branch ID". Carry the active branch so the
        // link opens straight to this branch's board (A133 follow-up).
        if (item.to === '/kds' && activeBranchId) {
          return { ...item, to: `/kds?branch_id=${activeBranchId}` };
        }
        return item;
      }
      let label = e.label;
      if (e.label === 'Menu')  label = words.catalogueGroup;   // Menu / Catalogue
      if (e.label === 'Stock') label = words.stockGroup;       // Inventory / Stock (A573: was "Purchasing" for a shop)
      let items = e.items.filter(it => allowed(it.verticals)).map(relabel);
      if (isFood && e.label === 'Stock') {
        const idx = items.findIndex(i => i.to === '/dashboard/stock/ingredients');
        const at  = idx >= 0 ? idx + 1 : 0;
        items = [...items.slice(0, at), relabel(packagedStockItem), ...items.slice(at)];
      }
      return { ...e, label, items };
    })
    .filter(e => (isGroup(e) ? allowed(e.verticals) && e.items.length > 0 : allowed(e.verticals)))
    // A550: what a partner's keys open (NAV_KEYS); the owner's '*' opens everything.
    .map(e => (isGroup(e) ? { ...e, items: e.items.filter(i => mayOpen(i.to)) } : e))
    .filter(e => (isGroup(e) ? e.items.length > 0 : mayOpen(e.to)));

  // ── Accordion nav: exactly one group open at a time ─────────────────────────
  // On load, only the group holding the current route is open (nothing else),
  // which fixes the old "everything expanded" wall. Opening a group closes the
  // others. The choice is remembered across reloads, and navigating into a page
  // always opens its group.
  const navLocation = useLocation();
  const activeGroup = activeGroupLabel(nav, navLocation.pathname);
  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    if (activeGroup) return activeGroup;
    try { return localStorage.getItem('nav.openGroup'); } catch { return null; }
  });
  useEffect(() => { if (activeGroup) setOpenGroup(activeGroup); }, [activeGroup]);
  useEffect(() => {
    try {
      if (openGroup) localStorage.setItem('nav.openGroup', openGroup);
      else localStorage.removeItem('nav.openGroup');
    } catch { /* storage unavailable — in-memory only */ }
  }, [openGroup]);
  const toggleGroup = (label: string) => setOpenGroup(cur => (cur === label ? null : label));

  // A463 (owner, 2026-10-13: "make it mobile responsive"): on a phone the sidebar is a drawer behind ☰ — it took 224 of a
  // 360-pixel screen. Closed whenever a page is opened. From md (768px) up it is the fixed sidebar, as before.
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { setNavOpen(false); }, [navLocation.pathname]);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount]     = useState(0);
  const [bellOpen, setBellOpen]           = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  // A609 (owner, 2026-10-29: the notification "unreadable on a mobile browser"): on a phone the panel was drawn inside the
  // drawer (its transform made `fixed` mean the 256-px drawer) — now it is placed on the page itself, full width with a
  // 12-px gutter, its list scrolling inside the screen; from md up it stays the dropdown under the bell.
  const bellPanelRef = useRef<HTMLDivElement>(null);
  const [isPhone, setIsPhone] = useState(() => { try { return window.matchMedia('(max-width: 767px)').matches; } catch { return false; } });
  useEffect(() => {
    let mq: MediaQueryList;
    try { mq = window.matchMedia('(max-width: 767px)'); } catch { return; }
    const on = () => setIsPhone(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  const fetchNotifications = useCallback(async () => {
    try {
      const { notifications: data, unreadCount: count } = await api.get<{
        notifications: Notification[]; unreadCount: number;
      }>('/api/notifications?limit=10');
      setNotifications(data);
      setUnreadCount(count);
    } catch { /* non-critical */ }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(whenVisible(fetchNotifications), 60_000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node) && !bellPanelRef.current?.contains(e.target as Node)) {
        setBellOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // ── A450: Approvals badge — changes made on a till that wait for the owner (0 for anyone who does not decide) ──
  const [approvalsCount, setApprovalsCount] = useState(0);
  useEffect(() => {
    const check = () => { api.get<{ count: number }>('/api/changes/count').then((r) => setApprovalsCount(Number(r?.count) || 0)).catch(() => {}); };
    check();
    const interval = setInterval(whenVisible(check), 60_000);
    return () => clearInterval(interval);
  }, []);
  // ── A545: credit sales waiting for a manager's confirmation (0 for anyone who may not see them) ──
  const [creditCount, setCreditCount] = useState(0);
  useEffect(() => {
    const check = () => { api.get<{ awaiting: number }>('/api/credit/sales/count').then((r) => setCreditCount(Number(r?.awaiting) || 0)).catch(() => {}); };
    check();
    const interval = setInterval(whenVisible(check), 120_000);
    return () => clearInterval(interval);
  }, []);
  // ── A564: requests from other branches waiting for an answer (0 for anyone who does not handle transfers) ──
  const [branchRequestsCount, setBranchRequestsCount] = useState(0);
  useEffect(() => {
    const check = () => { api.get<{ incoming: number }>('/api/stock/requests/count').then((r) => setBranchRequestsCount(Number(r?.incoming) || 0)).catch(() => {}); };
    check();
    const interval = setInterval(whenVisible(check), 120_000);
    return () => clearInterval(interval);
  }, []);
  const badges: Record<string, number> = { approvals: approvalsCount, credit: creditCount, branchRequests: branchRequestsCount };

  // ── Low-stock badge ─────────────────────────────────────────────────────────
  const [lowStockCount, setLowStockCount] = useState(0);

  useEffect(() => {
    async function checkLowStock() {
      try {
        const items = await api.get<{ id: string; current_stock: number; reorder_level: number }[]>(
          '/api/stock/ingredients?status=active'
        );
        const count = (items ?? []).filter(i => Number(i.current_stock) <= Number(i.reorder_level)).length;
        setLowStockCount(count);
      } catch { /* non-critical */ }
    }
    checkLowStock();
    const interval = setInterval(whenVisible(checkLowStock), 5 * 60_000); // every 5 min
    return () => clearInterval(interval);
  }, []);

  const markRead = async (id: string) => {
    try {
      await api.patch(`/api/notifications/${id}/read`, {});
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read_at: new Date().toISOString() } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch { /* silent */ }
  };

  const markAllRead = async () => {
    try {
      await api.patch('/api/notifications/read-all', {});
      setNotifications(prev => prev.map(n => ({ ...n, read_at: n.read_at ?? new Date().toISOString() })));
      setUnreadCount(0);
    } catch { /* silent */ }
  };

  // A609: the notification panel — a dropdown under the bell from md up; on a phone a sheet across the top of the screen
  // (12-px gutter, never wider than the screen, the list scrolls inside it), with larger type and readable greys.
  const bellPanel = (
    <div ref={bellPanelRef} data-testid="notification-panel" role="dialog" aria-label={w('notifications')}
      className={`${isPhone
        ? 'fixed inset-x-3 top-3 z-[70] max-h-[calc(100dvh-24px)]'
        : 'absolute start-0 top-full mt-2 w-80 z-50 max-h-[min(28rem,calc(100dvh-6rem))]'} flex flex-col bg-gray-900 border border-gray-800 rounded-xl shadow-2xl overflow-hidden animate-pop-in`}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-800 flex-shrink-0">
        <p className="text-white text-sm font-semibold">{w('notifications')}</p>
        <div className="flex items-center gap-3">
          {unreadCount > 0 && (
            <button onClick={markAllRead} className="text-sm md:text-xs font-medium text-swift-text hover:text-swift-text-hover transition-colors">
              {w('markAllRead')}
            </button>
          )}
          {isPhone && (
            <button onClick={() => setBellOpen(false)} aria-label={w('closeNotifications')}
              className="-me-1 p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {notifications.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <div className="flex justify-center mb-2 text-gray-500"><NavIcon name="bell" size={28} /></div>
            <p className="text-gray-400 text-sm">{w('noNotifications')}</p>
          </div>
        ) : notifications.map(n => (
          <div key={n.id} onClick={() => { if (!n.read_at) markRead(n.id); }}
            className={`flex gap-3 px-4 py-3 border-b border-gray-800/50 cursor-pointer hover:bg-gray-800/40 ${!n.read_at ? 'bg-action-500/5' : ''}`}>
            <NavIcon name={TYPE_ICON[n.type] ?? TYPE_ICON.default} className="flex-shrink-0 mt-0.5 text-gray-400" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm md:text-xs font-medium leading-snug break-words ${n.read_at ? 'text-gray-300' : 'text-white'}`}>{n.title}</p>
                {!n.read_at && <span className="flex-shrink-0 w-2 h-2 rounded-full bg-action-500 mt-1.5 md:mt-1" />}
              </div>
              {n.message && <p className="text-gray-400 text-[13px] md:text-xs leading-snug mt-0.5 line-clamp-3 md:line-clamp-2 break-words">{n.message}</p>}
              <p className="text-gray-500 text-xs mt-1">{relative(n.created_at, Date.now(), ago)}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="px-4 py-2.5 border-t border-gray-800 flex-shrink-0">
        <button onClick={() => { setBellOpen(false); fetchNotifications(); }}
          className="text-sm md:text-xs text-gray-400 hover:text-white transition-colors">
          {w('refresh')}
        </button>
      </div>
    </div>
  );

  // The Android owner-phone app wears a native shell (bottom tabs + More) around the SAME pages. Web and desktop never
  // enter this branch — they keep the sidebar below. The nav, badges, brand look and notifications are already computed
  // above, so the shell is a presentation swap, not a second implementation.
  if (isNativeApp()) {
    return (
      <>
        <MobileShell
          business={business} look={look} band={band} logoChip={logoChip}
          nav={nav} badges={badges} signOut={signOut}
          unreadCount={unreadCount} bellOpen={bellOpen} setBellOpen={setBellOpen} bellPanel={bellPanel}
        />
        <CommandPalette />
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] bg-gray-950 text-white overflow-hidden">
      {navOpen && <div className="fixed inset-0 z-30 bg-black/60 md:hidden animate-fade-in" onClick={() => setNavOpen(false)} aria-hidden />}
      <aside data-testid="dashboard-sidebar"
        className={`fixed inset-y-0 start-0 z-40 w-64 transform transition-transform duration-200 md:static md:z-auto md:w-56 md:translate-x-0
          ${navOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full'} flex-shrink-0 bg-gray-900 border-e border-gray-800 flex flex-col${look?.primary ? ' brand-sidebar' : ''}`}>

        {band && <div aria-hidden className="h-1 flex-shrink-0" style={{ background: band }} data-testid="dashboard-brand-band" />}
        {/* Logo, name and bell on one row; the branch picker under them, full width */}
        <div className="px-4 pt-5 pb-4 border-b border-gray-800 brand-divider space-y-3">
          <div className="flex items-center gap-3">
            {look?.logo ? (
              <img src={look.logo} alt="" data-testid="dashboard-brand-logo"
                className={`h-11 w-11 flex-shrink-0 object-contain rounded-xl p-1 ${logoChip}`} />
            ) : (
              <span aria-hidden data-testid="dashboard-brand-initial"
                className="h-11 w-11 flex-shrink-0 rounded-xl bg-action-500/15 text-action-400 font-bold text-lg flex items-center justify-center">
                {(business?.name ?? '').trim().charAt(0).toUpperCase() || '·'}
              </span>
            )}
            <p className="flex-1 min-w-0 text-white font-bold text-base leading-tight line-clamp-2 break-words" title={business?.name ?? ''}>
              {business?.name ?? '…'}
            </p>
            <div className="relative flex-shrink-0" ref={bellRef}>
              <button onClick={() => setBellOpen(p => !p)} aria-label={w('notifications')}
                className="relative h-9 w-9 flex items-center justify-center text-gray-400 hover:text-white transition-colors rounded-lg hover:bg-gray-800">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -end-0.5 bg-red-500 text-white text-[9px] font-bold min-w-[16px] h-4 rounded-full flex items-center justify-center px-0.5">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
              {/* A609: on a phone the panel goes to the page itself (createPortal) — see bellPanelRef above. */}
              {bellOpen && (isPhone ? createPortal(bellPanel, document.body) : bellPanel)}
            </div>
          </div>
          <BranchSelector />
          {/* A627: global search — opens the command palette (also Cmd/Ctrl-K anywhere). */}
          <button type="button" data-testid="nav-search"
            onClick={() => window.dispatchEvent(new Event('zaptill:open-search'))}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-400 bg-gray-800/60 hover:bg-gray-800 hover:text-white transition-colors">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" />
            </svg>
            <span className="flex-1 text-start">{w('searchDots')}</span>
            <kbd className="hidden md:inline text-[10px] text-gray-500">⌘K</kbd>
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {nav.map((entry) =>
            isGroup(entry) ? (
              <NavGroupItem key={entry.label} group={entry}
                isOpen={openGroup === entry.label}
                onToggle={() => toggleGroup(entry.label)} />
            ) : (
              <NavLink key={entry.to} to={entry.to} title={entry.hint} end={entry.end ?? entry.to === '/dashboard'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                    isActive ? 'nav-active bg-action-500/10 text-action-400' : 'text-gray-400 hover:text-white hover:bg-gray-800'
                  }`
                }>
                <NavIcon name={entry.icon} className="flex-shrink-0" />
                {entry.sub ? (
                  <span className="flex flex-col leading-tight min-w-0">
                    <span className="truncate">{navLabel(entry.label, w)}</span>
                    <span className="text-[10px] text-gray-600 truncate">{entry.sub}</span>
                  </span>
                ) : navLabel(entry.label, w)}
                {entry.badgeKey && (badges[entry.badgeKey] ?? 0) > 0 && (
                  <span data-testid={`nav-badge-${entry.badgeKey}`}
                    className="ms-auto min-w-[1.25rem] px-1.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-bold text-center">
                    {badges[entry.badgeKey] > 99 ? '99+' : badges[entry.badgeKey]}
                  </span>
                )}
              </NavLink>
            )
          )}
        </nav>

        <div className="px-3 py-4 border-t border-gray-800 space-y-1">
          <ThemeToggle />
          {/* Multilingual: English ⇄ the business's second language for this user (nothing without one). */}
          <LanguageToggle testId="nav-language-toggle"
            className="block w-full text-start px-3 py-2 text-sm text-gray-500 hover:text-white hover:bg-gray-800 rounded-lg transition-colors" />
          {/* 0.6.35 (A384): "What to do when" + who to call (the shop's tech) */}
          <NavLink to="/help" data-testid="nav-help"
            className="block w-full text-start px-3 py-2 text-sm text-gray-500 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
            {w('help')}
          </NavLink>
          <button onClick={signOut}
            className="w-full text-start px-3 py-2 text-sm text-gray-500 hover:text-white hover:bg-gray-800 rounded-lg transition-colors">
            {w('signOut')}
          </button>
          <p className="px-3 pt-1 text-[10px] text-gray-600 select-none">{w('poweredBy')}</p>
          {/* 0.6.28: which release this website and the cloud run */}
          <div className="px-3"><ReleaseBadge getCloud={() => api.get('/api/version')} /></div>
        </div>
      </aside>

      {/* A583: `relative` makes the scroll container the containing block of every absolutely placed element inside a page (an
          sr-only label is position:absolute). Without it such an element escaped to the window, which then scrolled past the
          100dvh layout into an empty band (the owner on Analytics > Costs: "scroll down to an empty space"). */}
      <main className="relative flex-1 min-w-0 overflow-y-auto flex flex-col" data-testid="dashboard-main">
        {/* A463: the phone's top bar — ☰ opens the menu; the business and its unread notifications at a glance. */}
        <div className="md:hidden sticky top-0 z-20 flex items-center gap-3 px-3 h-12 bg-gray-900 border-b border-gray-800 brand-divider">
          <button data-testid="nav-open" onClick={() => setNavOpen(true)} aria-label={w('openMenu')}
            className="p-2 -ms-1 rounded-lg text-gray-300 hover:text-white hover:bg-gray-800">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          {look?.logo && <img src={look.logo} alt="" className={`h-7 max-w-[56px] object-contain rounded p-0.5 flex-shrink-0 ${logoChip}`} />}
          <p className="flex-1 min-w-0 truncate text-sm font-semibold text-white">{business?.name ?? 'ZapTill'}</p>
          {/* A627: search on the phone (Cmd/Ctrl-K is desktop-only). */}
          <button data-testid="nav-search-mobile" onClick={() => window.dispatchEvent(new Event('zaptill:open-search'))}
            aria-label={w('search')} className="p-2 -me-1 rounded-lg text-gray-300 hover:text-white hover:bg-gray-800">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
          </button>
          {/* A609: opens the panel over the page (no longer through the menu drawer). */}
          {unreadCount > 0 && (
            <button onClick={() => setBellOpen(true)} aria-label={w('notifications')}
              className="min-w-[1.5rem] h-6 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold">{unreadCount > 99 ? '99+' : unreadCount}</button>
          )}
        </div>
        <CloudTrialNotice />
        <Outlet key={activeBranchId ?? 'all'} />
      </main>

      {/* A627: the global search overlay (Cmd/Ctrl-K, or the Search button). */}
      <CommandPalette />
    </div>
  );
}
