/**
 * commandDestinations.ts — A627 (owner, 2026-11-26: "add a search functionality that they can use to navigate the system,
 * web specifically"): every place the global search (CommandPalette) can jump to — each sidebar page and report, plus the
 * buried Settings tabs (Business profile, Roles and permissions, Payments…) so a switch the owner can't find is one search
 * away. Mirrors DashboardLayout's NAV and the routes in App.tsx.
 *
 * Each entry is gated exactly like the sidebar: `keys` — ANY of them grants it (usePermissions().can; absent = everyone) —
 * and `verticals` — the business types it applies to (absent = every business). The page still guards every request, so
 * this only decides what the search OFFERS.
 *
 * Words (multilingual): each place's name and group are words of the search (core/words/office/daily/command.ts) —
 * visibleDestinations says them in the palette's language, and keeps the English name among the keywords, so an owner
 * who types the English name still finds it.
 */
import { FOOD_SERVICE_TYPES, NON_FOOD_SERVICE_TYPES } from '@zaptill/core/businessTerms';
import { inEnglish, type Say, type WordOf } from '@zaptill/core/words/define';
import { DAILY_COMMAND_WORDS } from '@zaptill/core/words/office/daily/command';

type CommandWord = WordOf<typeof DAILY_COMMAND_WORDS>;
export type CommandSay = Say<(typeof DAILY_COMMAND_WORDS)['en']>;
const ENGLISH: CommandSay = inEnglish(DAILY_COMMAND_WORDS);

/** A place, as written below: its name and group are words. */
export interface Place {
  to: string;
  label: Exclude<CommandWord, `g${string}`>;
  /** The breadcrumb shown in the palette, e.g. "Settings · Business". */
  group: Extract<CommandWord, `g${string}`>;
  /** Extra words to match on (synonyms the owner might type, in English). */
  keywords?: string[];
  /** ANY of these permission keys grants it; absent = everyone. */
  keys?: string[];
  /** Business types it applies to; absent = every business. */
  verticals?: string[];
}

/** A place as the palette shows it: its name and group said in the palette's language. */
export interface Destination extends Omit<Place, 'label' | 'group'> { label: string; group: string }

const FOOD: string[] = [...FOOD_SERVICE_TYPES];
// A571/A577: the label destinations (Print labels, Scale labels) are a shop's — hidden from restaurants and cafés.
const SHOP: string[] = [...NON_FOOD_SERVICE_TYPES];
const REPORT_KEYS = ['reports.overview', 'reports.sales', 'reports.items', 'reports.staff', 'reports.shifts', 'reports.voids',
  'reports.inventory', 'reports.fuel', 'reports.tax', 'reports.costs', 'reports.labour', 'reports.monthly_pack',
  'reports.payments', 'reports.export'];
const BUSINESS_SECTION = ['settings.business', 'settings.branches', 'settings.payments', 'settings.reversals',
  'settings.integrations', 'settings.pos', 'receipt.manage', 'tables.manage', 'etims.manage', 'settings.tax',
  'settings.sales_rules', 'settings.webhooks', 'settings.report_emails', 'settings.pos_layout'];
const DEVICES_SECTION = ['devices.view', 'devices.approve', 'stations.manage'];

export const DESTINATIONS: Place[] = [
  // ── Top level ──────────────────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard',               label: 'overview',        group: 'gDashboard', keywords: ['home', 'dashboard', 'today'] },
  { to: '/dashboard/analytics',     label: 'analytics',       group: 'gDashboard', keywords: ['trends', 'insights', 'menu engineering'], keys: ['reports.analytics'] },
  { to: '/dashboard/watch-list',    label: 'watchList',      group: 'gDashboard', keywords: ['loss prevention', 'voids', 'void', 'alerts', 'unusual', 'fraud', 'exceptions'], keys: ['reports.voids'] },
  { to: '/dashboard/attendance',    label: 'attendance',      group: 'gDashboard', keywords: ['clock in', 'punches', 'hours', 'who came in'], keys: ['attendance.view'] },
  { to: '/dashboard/pos',           label: 'openPos',        group: 'gDashboard', keywords: ['till', 'sell', 'point of sale', 'cashier'], keys: ['orders.create'] },
  { to: '/kds',                     label: 'kdsFull', group: 'gDashboard', keywords: ['kitchen', 'orders screen', 'kds'], keys: ['stations.manage'], verticals: FOOD },
  { to: '/dashboard/inventory',     label: 'inventory',       group: 'gStock', keywords: ['stock on hand', 'packaged goods'], keys: ['inventory.view'] },
  { to: '/dashboard/approvals',     label: 'approvals',       group: 'gDashboard', keywords: ['pos changes', 'approve', 'pending changes'], keys: ['changes.approve'] },
  { to: '/dashboard/reservations',  label: 'reservations',    group: 'gDashboard', keywords: ['bookings', 'waitlist', 'table booking'], keys: ['reservations.manage'], verticals: FOOD },

  // ── Menu / Catalogue ───────────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/menus',         label: 'menus',           group: 'gMenu', keywords: ['menu', 'departments', 'groups', 'catalogue'], keys: ['products.view', 'menu.edit'] },
  { to: '/dashboard/categories',    label: 'categories',      group: 'gMenu', keywords: ['category', 'sections'], keys: ['products.view', 'menu.edit'] },
  { to: '/dashboard/products',      label: 'products',        group: 'gMenu', keywords: ['items', 'menu items', 'prices', 'what you sell'], keys: ['products.view', 'menu.edit'] },
  { to: '/dashboard/products/labels', label: 'printLabels',  group: 'gMenu', keywords: ['barcode', 'labels', 'shelf labels'], keys: ['products.view', 'menu.edit', 'inventory.view'], verticals: SHOP },
  { to: '/dashboard/discounts',     label: 'discounts',       group: 'gMenu', keywords: ['discount', 'promo code'], keys: ['menu.offers'] },
  { to: '/dashboard/offers',        label: 'offers',          group: 'gMenu', keywords: ['offers', 'specials', 'deals'], keys: ['menu.offers'] },
  { to: '/dashboard/combos',        label: 'comboMeals',     group: 'gMenu', keywords: ['combo', 'set meal', 'bundle'], keys: ['menu.edit'], verticals: FOOD },

  // ── Stock ──────────────────────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/stock/ingredients',     label: 'ingredients',     group: 'gStock', keywords: ['raw materials', 'recipe stock'], keys: ['ingredients.manage', 'inventory.view'], verticals: FOOD },
  { to: '/dashboard/stock/purchase-orders', label: 'purchaseOrders', group: 'gStock', keywords: ['po', 'order stock', 'buy stock'], keys: ['inventory.receive'] },
  { to: '/dashboard/stock/suppliers',       label: 'suppliers',       group: 'gStock', keywords: ['vendors', 'supplier bills'], keys: ['inventory.receive', 'payables.view', 'payables.manage'] },
  { to: '/dashboard/stock/transfers',       label: 'stockTransfers', group: 'gStock', keywords: ['move stock', 'transfer'], keys: ['inventory.transfer'] },
  { to: '/dashboard/stock/other-branches',  label: 'otherBranches',  group: 'gStock', keywords: ['branch stock', 'request stock'], keys: ['inventory.view', 'inventory.transfer'] },
  { to: '/dashboard/stock/counts',          label: 'stockCounts',    group: 'gStock', keywords: ['stock take', 'count', 'blind count'], keys: ['inventory.count', 'inventory.adjust'] },
  { to: '/dashboard/stock/wastage',         label: 'wastage',         group: 'gStock', keywords: ['waste', 'spoiled', 'write off', 'damaged'], keys: ['inventory.waste', 'reports.inventory'] },
  { to: '/dashboard/stock/expiry',          label: 'expiry',          group: 'gStock', keywords: ['batches', 'expiry dates', 'expiring'], keys: ['inventory.view'] },

  // ── Finance ────────────────────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/orders',        label: 'orders',          group: 'gFinance', keywords: ['sales', 'transactions', 'order history'], keys: ['orders.view_all'] },
  { to: '/dashboard/expenses',      label: 'expenses',        group: 'gFinance', keywords: ['costs', 'spending', 'pay outs'], keys: ['expenses.view', 'expenses.manage'] },
  { to: '/dashboard/reports',       label: 'reports',         group: 'gFinance', keywords: ['dsr', 'sales report', 'z report', 'daily report'], keys: REPORT_KEYS },
  { to: '/dashboard/shift-reports', label: 'shiftReports',   group: 'gFinance', keywords: ['z report', 'drawer report', 'cashier shift', 'close shift'], keys: ['reports.shifts', 'shifts.confirm'] },
  { to: '/dashboard/turnover',      label: 'tableTurnover',  group: 'gFinance', keywords: ['tables', 'covers', 'seating'], keys: ['orders.view_all'], verticals: FOOD },
  { to: '/dashboard/open-drawers',  label: 'openDrawers',    group: 'gFinance', keywords: ['drawer', 'cash drawer', 'force close'], keys: ['shifts.force_close', 'shifts.confirm'] },
  { to: '/dashboard/tills-days',    label: 'posDays',      group: 'gFinance', keywords: ['close day', 'open day', 'pos days', 'close branch'], keys: ['shifts.close_day', 'shifts.force_close'] },

  // ── Customers ──────────────────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/customers',         label: 'customers',        group: 'gCustomers', keywords: ['crm', 'loyalty', 'contacts'], keys: ['customers.view'] },
  { to: '/dashboard/customers/credit',  label: 'creditAccounts',  group: 'gCustomers', keywords: ['on account', 'debtors', 'owing', 'credit'], keys: ['customers.credit', 'customers.view'] },

  // ── Settings · Users and access ───────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/settings/users/staff',    label: 'staffMembers',          group: 'gUsers', keywords: ['employees', 'add staff', 'team', 'pins'], keys: ['staff.view', 'staff.edit'] },
  { to: '/dashboard/settings/users/roles',    label: 'roles',  group: 'gUsers', keywords: ['rights', 'access', 'permissions', 'who can', 'role'], keys: ['staff.roles'] },
  { to: '/dashboard/settings/users/security', label: 'mySecurity', group: 'gUsers', keywords: ['password', 'sign in code', 'my account'] },

  // ── Settings · Devices and printers ───────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/settings/devices/terminals',      label: 'terminals', group: 'gDevices', keywords: ['tills', 'devices', 'fleet', 'approve device'], keys: DEVICES_SECTION },
  { to: '/dashboard/settings/devices/printers',       label: 'printers',                group: 'gDevices', keywords: ['printer', 'receipt printer', 'thermal'], keys: DEVICES_SECTION },
  { to: '/dashboard/settings/devices/stations',       label: 'printStations',          group: 'gDevices', keywords: ['kitchen printer', 'bar', 'station', 'where it prints'], keys: DEVICES_SECTION },
  { to: '/dashboard/settings/devices/kitchen-display', label: 'kitchenDisplay',        group: 'gDevices', keywords: ['kds', 'kitchen screen'], keys: ['stations.manage'], verticals: FOOD },

  // ── Settings · Business ───────────────────────────────────────────────────────────────────────────────────────
  { to: '/dashboard/settings/business/profile',   label: 'businessProfile',        group: 'gBusiness', keywords: ['receipt rules', 'history', 'cashier sees sales', 'shift sales', 'blind close', 'hours', 'opening hours', 'name'], keys: ['settings.business'] },
  { to: '/dashboard/settings/business/branding',  label: 'branding',      group: 'gBusiness', keywords: ['logo', 'colours', 'colors', 'theme'], keys: ['settings.business'] },
  { to: '/dashboard/settings/business/branches',  label: 'branches',                group: 'gBusiness', keywords: ['branch', 'outlet', 'location', 'add branch'], keys: ['settings.branches'] },
  { to: '/dashboard/settings/business/payments',  label: 'paymentMethods',         group: 'gBusiness', keywords: ['tender', 'mpesa', 'card', 'cash', 'pay method'], keys: ['settings.payments'] },
  { to: '/dashboard/settings/business/voids-refunds', label: 'voidRefundRules', group: 'gBusiness', keywords: ['void', 'voids', 'refund', 'refunds', 'void window', 'offline rules'], keys: ['settings.reversals'] },
  { to: '/dashboard/settings/business/pos-options', label: 'posOptions',           group: 'gBusiness', keywords: ['delivery fee', 'pay later', 'sign-in codes', 'loyalty', 'web pos', 'online pos'], keys: ['settings.pos'] },
  { to: '/dashboard/settings/business/loss-alerts', label: 'lossAlerts', group: 'gBusiness', keywords: ['watch list', 'voids', 'void', 'alerts', 'loss'], keys: ['settings.business', 'reports.voids'] },
  { to: '/dashboard/settings/business/credit-approvals', label: 'creditApprovals',  group: 'gBusiness', keywords: ['who approves credit', 'credit limit'], keys: ['customers.credit'] },
  { to: '/dashboard/settings/business/scale-labels', label: 'scaleLabels',         group: 'gBusiness', keywords: ['weighing', 'scale', 'barcode scale'], keys: ['settings.business'], verticals: SHOP },
  { to: '/dashboard/settings/business/setup',     label: 'verticalSetup',          group: 'gBusiness', keywords: ['restaurant setup', 'parking setup', 'petrol setup', 'minimart setup'], keys: ['settings.business'] },
  { to: '/dashboard/settings/business/integrations',         label: 'integrations',  group: 'gBusiness', keywords: ['mpesa', 'kra', 'etims', 'webhooks', 'qr ordering'], keys: ['settings.integrations'] },
  { to: '/dashboard/settings/business/integrations/mpesa',   label: 'mpesaNumber', group: 'gBusiness', keywords: ['mpesa', 'paybill', 'buy goods', 'store number'], keys: ['settings.mpesa', 'settings.integrations'] },
  { to: '/dashboard/settings/business/integrations/kra',     label: 'kraEtims',     group: 'gBusiness', keywords: ['kra', 'etims', 'tax', 'vat', 'fiscal'], keys: ['etims.manage'] },
  { to: '/dashboard/settings/business/integrations/webhooks', label: 'webhooks',     group: 'gBusiness', keywords: ['webhook', 'send sales', 'api', 'scheduled report emails'], keys: ['settings.webhooks', 'settings.integrations'] },
];

const typeKey = (t: string | null | undefined): string => String(t ?? '').trim().toLowerCase();

/** The destinations a person may reach: gated by `keys` (ANY, via `can`) and the business `vertical` — exactly as the
 *  sidebar is. An entry with no keys shows for everyone; with no verticals, for every business. Their names and groups
 *  said with `say` (the palette's words; left out, English); the English name joins the keywords. */
export function visibleDestinations(
  can: (key: string) => boolean,
  vertical: string | null | undefined,
  say: CommandSay = ENGLISH,
): Destination[] {
  const v = typeKey(vertical);
  const known = v !== '';
  return DESTINATIONS.filter((d) => {
    if (d.verticals && known && !d.verticals.map(typeKey).includes(v)) return false;
    return !d.keys || d.keys.some((k) => can(k));
  }).map((d) => {
    const english = ENGLISH(d.label), label = say(d.label);
    return { ...d, label, group: say(d.group), keywords: label === english ? d.keywords : [english.toLowerCase(), ...(d.keywords ?? [])] };
  });
}

/** Rank the destinations against the typed query: a label prefix beats a label word-start, which beats any substring in
 *  the label, keywords or group. Empty query keeps the natural order. Returns at most `limit`. */
export function rankDestinations(list: Destination[], query: string, limit = 12): Destination[] {
  const q = query.trim().toLowerCase();
  if (!q) return list.slice(0, limit);
  const score = (d: Destination): number => {
    const label = d.label.toLowerCase();
    if (label.startsWith(q)) return 0;
    if (label.split(/\s+/).some((w) => w.startsWith(q))) return 1;
    if (label.includes(q)) return 2;
    if ((d.keywords ?? []).some((k) => k.toLowerCase().includes(q))) return 3;
    if (d.group.toLowerCase().includes(q)) return 4;
    return 99;
  };
  return list
    .map((d) => ({ d, s: score(d) }))
    .filter((x) => x.s < 99)
    .sort((a, b) => a.s - b.s || a.d.label.localeCompare(b.d.label))
    .slice(0, limit)
    .map((x) => x.d);
}
